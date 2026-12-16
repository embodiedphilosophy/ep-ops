// Videos › Instagram clips: ask for Reel clips, the worker's clips arrive with their captions, staff correct the captions,
// the "recaption" job is fired with the corrected lines, the new clip replaces the old, a failed redo shows, and a clip
// made before captions were kept has no editor. Phone width with the editor open.
// The Social library: finished clips are copied to Drive and listed in the Upload Log with a caption in the teacher's words;
// a set with no teacher waits for one; a remade clip retires its old entry; the Reel maker offers the clips with their captions.
// Start with: MOCK_VIMEO=1 bash scripts/ops-test/run.sh   (Vimeo reads from the mock; dispatches logged as GITHUB DISPATCH)
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const OUT = __dirname + '/out';
const cookie = fs.readFileSync(OUT + '/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const SECRET = 'mock-pipeline-secret-0123456789abcdef';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const worker = async (path, body) => {
  const r = await fetch(BASE + '/api/youtube' + path, { method: 'POST', headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
// What the mock wrote to the Upload Log, and the clip downloads from Vimeo
const libLog = () => { const l = fs.readFileSync(OUT + '/mock.log', 'utf8').split('\n'); const rows = l.filter(x => /^WROTE 'Upload Log'!A([2-9]|\d\d+):/.test(x));
  return { adds: rows.length, retired: l.filter(x => /^WROTE 'Upload Log'!P\d+ \[\["TRUE"\]\]/.test(x)).length, downloads: l.filter(x => x.startsWith('VIMEO DOWNLOAD')).length, text: rows.join('\n') }; };
// The Library's Video tab as the app serves it (retired clips left out)
const libRows = async pg => (await pg.evaluate(async () => (await fetch('/api/ops/social?view=videos')).json())).rows.map(r => r.values);
const dispatches = () => fs.readFileSync(OUT + '/mock.log', 'utf8').split('\n').filter(l => l.startsWith('GITHUB DISPATCH'));
const W = (w, s, e) => ({ w, s, e });
const CAPS = [
  { s: 0.2, e: 1.0, words: [W('When', 0.2, 0.45), W('we', 0.45, 0.6), W('speak', 0.6, 1.0)] },
  { s: 1.0, e: 1.8, words: [W('of', 1.0, 1.1), W('prakasha,', 1.1, 1.8)] },
  { s: 2.0, e: 2.5, words: [W('the', 2.0, 2.1), W('light', 2.1, 2.5)] },
];
const clip = (n, extra = {}) => ({ start_sec: 600 + n * 100, end_sec: 650 + n * 100, why: `Moment ${n}`, opening_words: `Opening ${n}`, vimeo_id: String(88000 + n), link: `https://vimeo.com/${88000 + n}/abc${n}`, ...extra });

(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.setDefaultTimeout(15000);
  p.on('pageerror', e => { console.log('PAGE ERROR', e.message); process.exitCode = 1; });

  // Ask for clips from a recent course video
  await p.goto(BASE + '/ops/youtube?tab=choose', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  const card = p.locator('.vid-card', { hasText: 'Christian Mysticism' });
  await card.getByRole('button', { name: 'Find Reel clips' }).click();
  ok(await card.getByRole('button', { name: 'Find the clips' }).isDisabled(), 'the teacher is asked for before finding clips');
  await card.getByLabel('Teacher').fill('Cynthia Bourgeault');
  await card.getByRole('button', { name: 'Find the clips' }).click();
  await card.getByText(/Finding Reel clips/).waitFor();
  const d1 = dispatches().at(-1) || '';
  const setId = (d1.match(/"set_id":"(vc_[0-9a-f]+)"/) || [])[1];
  ok(/ clips /.test(d1) && /"vimeo_id":"77001"/.test(d1) && setId, 'Find Reel clips fires "clips" for the video');

  // The worker reports: two clips with captions, one from before captions were kept
  const r1 = await worker(`/clips/${setId}`, { clips: [clip(1, { captions: CAPS, crop_x: 0.42 }), clip(2, { captions: CAPS }), clip(3)] });
  ok(r1.status === 200 && r1.json.status === 'ready', 'POST /clips/{id} with captions is stored');

  await new Promise(r => setTimeout(r, 2500));   // the copies to the library run after the worker gets its answer
  const lib0 = libLog();
  ok(lib0.adds === 3 && lib0.downloads === 3, `the three clips are copied to Drive and listed in the Upload Log (${lib0.adds} rows, ${lib0.downloads} downloads)`);
  const cap0 = (await libRows(p)).find(v => v.clip_ref === `${setId}:0`)?.caption || '';
  ok(cap0 === '“When we speak of prakasha, the light”\n— Cynthia Bourgeault\n\nFrom Christian Mysticism: Body, Silence and the Heart.\nThe full session is at the link in our bio.', 'the caption: the teacher’s words in quotes, the byline, where it’s from, link in bio');
  console.log('   ' + cap0.replace(/\n/g, '\n   '));
  await p.goto(BASE + '/ops/youtube?tab=clips', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  const set = p.locator('.vid-set', { hasText: 'Christian Mysticism' });
  ok(/Teacher: Cynthia Bourgeault/.test(await set.innerText()) && /All clips are in the Social library/.test(await set.innerText()), 'the set says who is speaking and that its clips are in the library');
  const clips = set.locator('.vid-clips > li');
  ok(await clips.count() === 3, 'three clips shown');
  ok(await clips.nth(0).getByRole('button', { name: 'Edit captions' }).count() === 1, 'a clip with captions can be edited');
  ok(await clips.nth(2).getByRole('button', { name: 'Edit captions' }).count() === 0, 'a clip made before captions were kept has no editor');

  // Correct a Sanskrit word (same count: timing kept) and add a word to another line (timing shared out)
  await clips.nth(0).getByRole('button', { name: 'Edit captions' }).click();
  const ed = clips.nth(0).locator('.vid-caps');
  ok(await ed.locator('input').count() === 3, 'one box per caption line');
  ok(await clips.nth(0).getByRole('button', { name: 'Use for this week’s Reel' }).count() === 0, 'Use for the Reel is hidden while editing');
  await ed.getByRole('button', { name: /Remake the clip/ }).click();
  await ed.getByText('Nothing has changed yet.').waitFor();
  ok(true, 'remaking with nothing changed is refused');
  await ed.getByLabel('Caption at 0:01').fill('of prakāśa,');
  await ed.getByLabel('Caption at 0:02').fill('the inner light');
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
  const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(over <= 1, `phone width with the caption editor open: no sideways scroll (${over}px)`);
  await p.screenshot({ path: OUT + '/clips-captions-phone.png', fullPage: true });
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/clips-captions.png', fullPage: true });
  await ed.getByRole('button', { name: /Remake the clip/ }).click();
  await clips.nth(0).getByText(/Putting the corrected captions into the video/).waitFor();
  const d2 = dispatches().at(-1) || '';
  const pl = JSON.parse(d2.slice(d2.indexOf('{'), d2.lastIndexOf('}') + 1));
  ok(/ recaption /.test(d2) && pl.set_id === setId && pl.index === '0' && pl.vimeo_id === '77001' && pl.start === '700' && pl.end === '750' && pl.crop_x === '0.42', 'recaption fired for that clip, with its source, in/out and crop');
  ok(pl.lines.length === 3 && pl.lines[1].words[1].w === 'prakāśa,' && pl.lines[1].words[1].s === 1.1 && pl.lines[1].words[1].e === 1.8, 'a corrected word keeps its own timing');
  const l3 = pl.lines[2].words;
  ok(l3.map(w => w.w).join(' ') === 'the inner light' && l3[0].s === 2 && Math.abs(l3[2].e - 2.5) < 0.02 && l3[1].s > l3[0].s, 'an added word shares out the line’s time');
  ok(await clips.nth(0).getByRole('button', { name: 'Use for this week’s Reel' }).isDisabled(), 'the old clip can’t be sent to the Reel while its captions are being redone');
  const again = await p.evaluate(async id => (await fetch('/api/ops/youtube', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'clip-captions', id, index: 0, lines: ['x', 'y', 'z'] }) })).json(), setId);
  ok(/still being put into the video/.test(again.error || ''), 'a second correction while the first is running is refused');
  const mism = await p.evaluate(async id => (await fetch('/api/ops/youtube', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'clip-captions', id, index: 1, lines: ['only one'] }) })).json(), setId);
  ok(/Reload the page/.test(mism.error || ''), 'lines that no longer match the clip are refused');

  // The worker sends the new clip back
  const r2 = await worker(`/clips/${setId}/recaption`, { index: '0', vimeo_id: '99001', link: 'https://vimeo.com/99001/fff', captions: pl.lines, crop_x: 0.42 });
  ok(r2.status === 200, 'POST /clips/{id}/recaption stores the new clip');
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  const first = p.locator('.vid-set', { hasText: 'Christian Mysticism' }).locator('.vid-clips > li').first();
  ok(/99001\?h=fff/.test(await first.locator('iframe').getAttribute('src')), 'the new clip replaces the old one');
  ok(/of prakāśa, the inner light/.test(await first.locator('.quote').innerText()), 'the opening words follow the corrected captions');
  ok(await first.getByRole('button', { name: 'Edit captions' }).count() === 1, 'it can be corrected again');
  await new Promise(r => setTimeout(r, 2500));
  const lib1 = libLog();
  const r1s = (await libRows(p)).filter(v => v.clip_ref === `${setId}:0`);
  ok(lib1.retired === 1 && lib1.adds === 4 && r1s.length === 1 && /of prakāśa, the inner light/.test(r1s[0].caption), 'the remade clip replaces its library entry (old one retired, new one listed with the corrected words)');

  // Use for this week's Reel: the library copy is used (nothing downloaded again) and the caption comes with it
  const before = libLog().downloads;
  await first.getByRole('button', { name: 'Use for this week’s Reel' }).click();
  await p.waitForURL(/make=reel/);
  const seed = await p.evaluate(() => JSON.parse(sessionStorage.getItem('ep-reel-seed') || 'null'));
  ok(libLog().downloads === before && /^“When we speak of prakāśa, the inner light”\n— Cynthia Bourgeault/.test(seed?._caption || ''), 'Use for the Reel takes the library copy, with its caption');
  await p.waitForTimeout(800);
  const vids = p.locator('.pm-videos li');
  ok(await vids.count() >= 3 && /Christian Mysticism/.test(await vids.first().innerText()) && /Cynthia Bourgeault/.test(await vids.first().innerText()), 'the Reel maker offers the clip library, newest Reel clips first, with the teacher');
  ok(await p.locator('.pm-videos button.on').count() === 1, 'the clip sent from Videos is the one chosen');
  await p.screenshot({ path: OUT + '/clips-reel-maker.png', fullPage: false });
  await p.goto(BASE + '/ops/youtube?tab=clips', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);

  // A redo that fails says so, and can be sent again
  const second = p.locator('.vid-set', { hasText: 'Christian Mysticism' }).locator('.vid-clips > li').nth(1);
  await second.getByRole('button', { name: 'Edit captions' }).click();
  await second.getByLabel('Caption at 0:00').fill('When we say');
  await second.getByRole('button', { name: /Remake the clip/ }).click();
  await second.getByText(/Putting the corrected captions/).waitFor();
  await worker(`/clips/${setId}/recaption`, { index: '1', error: 'Vimeo didn’t accept the upload' });
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  const second2 = p.locator('.vid-set', { hasText: 'Christian Mysticism' }).locator('.vid-clips > li').nth(1);
  ok(/couldn’t be redone: Vimeo didn’t accept the upload/.test(await second2.innerText()) && await second2.getByRole('button', { name: 'Edit captions' }).count() === 1, 'a failed redo shows why and can be tried again');

  ok((await worker(`/clips/${setId}/recaption`, { index: '9', vimeo_id: '1' })).status >= 400, 'a clip that doesn’t exist is refused');

  // A set asked for without a teacher waits for one before going to the library
  const bare = await p.evaluate(async () => (await fetch('/api/ops/youtube', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'clips', vimeo_id: '77002' }) })).json());
  const added = libLog().adds;
  await worker(`/clips/${bare.set.id}`, { clips: [clip(7, { captions: CAPS })] });
  await new Promise(r => setTimeout(r, 1500));
  ok(libLog().adds === added, 'no teacher: nothing goes to the library yet');
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  const rb = p.locator('.vid-set', { hasText: 'The Radical Body' });
  await rb.getByLabel('Who is speaking?').fill('Pandit Rajmani Tigunait');
  await rb.getByRole('button', { name: 'Save' }).click();
  await rb.getByText(/Teacher: Pandit Rajmani Tigunait/).waitFor();
  await new Promise(r => setTimeout(r, 2500));
  ok(libLog().adds === added + 1 && /— Pandit Rajmani Tigunait/.test((await libRows(p)).find(v => v.clip_ref === `${bare.set.id}:0`)?.caption || ''), 'once the teacher is added, the clip goes to the library signed with their name');
  await p.goto(BASE + '/ops/social/library?tab=videos', { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(800);
  await p.screenshot({ path: OUT + '/clips-library.png', fullPage: false });
  const wrong = await fetch(BASE + `/api/youtube/clips/${setId}/recaption`, { method: 'POST', headers: { Authorization: 'Bearer wrong', 'Content-Type': 'application/json' }, body: '{}' });
  ok(wrong.status === 401, 'a wrong secret is refused');
  await b.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
