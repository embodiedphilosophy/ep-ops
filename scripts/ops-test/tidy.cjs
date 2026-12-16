// Program Design › Tidy up programs: an "Enrollment opens" event is suggested for the season it opens, attached, folds under that program on the front
// page, and can be taken out again. Only a note changes (mock database in memory); the event row is untouched. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  ok(await p.getByRole('link', { name: 'Tidy up programs' }).count() === 1, 'the front page links to Tidy up programs');
  const before = (await p.locator('tr', { hasText: 'Enrollment opens — Winter 2027' }).count());
  await p.getByRole('link', { name: 'Tidy up programs' }).click(); await p.waitForLoadState('networkidle');
  const row = p.locator('.tu-sec', { hasText: 'Probably belong to a program' }).locator('.tu-row', { hasText: 'Enrollment opens — Winter 2027' });
  ok(await row.count() === 1 && /Suggested: Enrollment opens before/.test(await row.innerText()), 'Enrollment opens is suggested for the season it opens', await p.locator('main.ops').innerText().then(t => t.slice(0, 300)));
  ok(await row.locator('select[aria-label="Which program it belongs to"]').inputValue() === 'ss-winter-2027', 'with that season already chosen');
  await p.screenshot({ path: __dirname + '/out/pd/tidy-ours.png', fullPage: true });
  await row.getByRole('button', { name: 'Attach' }).click(); await p.waitForTimeout(1500); await p.waitForLoadState('networkidle');
  ok(await p.locator('h2', { hasText: 'Already attached' }).count() === 1 && /Enrollment opens · Many Faces|Enrollment opens · /.test(await p.locator('.tu-sec', { hasText: 'Already attached' }).innerText()), 'it is listed as attached');
  let nested = false;
  for (let i = 0; i < 8 && !nested; i++) {
    await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
    nested = await p.locator('tr.ph-part', { hasText: 'Enrollment opens — Winter 2027' }).count() === 1;
    if (!nested) await p.waitForTimeout(10000);
  }
  ok(nested, 'on the front page it sits inside its program, with its kind');
  ok(/Enrollment opens/.test(await p.locator('tr.ph-part .ph-tag').first().innerText().catch(() => '')), 'tagged as Enrollment opens');
  await p.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  await p.locator('.tu-sec', { hasText: 'Already attached' }).getByRole('button', { name: /Take out/ }).click(); await p.waitForTimeout(1500);
  await p.reload({ waitUntil: 'networkidle' });
  ok(await p.locator('.tu-sec', { hasText: 'Probably belong to a program' }).locator('.tu-row', { hasText: 'Enrollment opens — Winter 2027' }).count() === 1, 'taking it out puts it back on its own');
  // a program and an event type that are not in the lists yet are added on the spot, and kept for next time
  const r2 = p.locator('.tu-row', { hasText: 'Meditation Resolution 2027' });
  await r2.locator('select[aria-label="Which program it belongs to"]').selectOption({ label: '+ A new program…' });
  await r2.locator('[aria-label="Name of the new program"]').fill('Wisdom School 2027');
  await r2.locator('select[aria-label="What kind of event it is"]').selectOption({ label: '+ A new type…' });
  await r2.locator('[aria-label="Name of the new event type"]').fill('Welcome call');
  await r2.getByRole('button', { name: 'Attach' }).click(); await p.waitForTimeout(2500); await p.reload({ waitUntil: 'networkidle' });
  const done = (await p.locator('.tu-sec', { hasText: 'Already attached' }).innerText()).replace(/\s+/g, ' ');
  ok(/Meditation Resolution 2027 Welcome call · Wisdom School 2027/.test(done), 'a new program and a new type are made and used', done);
  const other = p.locator('.tu-row', { hasText: 'Living Room Lecture: Taught Today' });
  const progs = await other.locator('select[aria-label="Which program it belongs to"] option').allInnerTexts();
  const types = await other.locator('select[aria-label="What kind of event it is"] option').allInnerTexts();
  ok(progs.includes('Wisdom School 2027') && types.includes('Welcome call'), 'both are in the lists for the next event', progs.join() + ' | ' + types.join());
  // entries that aren't programs, or were cancelled, can be hidden (and shown again); nothing on the schedule changes
  await p.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  const lr = p.locator('.tu-row', { hasText: 'Living Room Lecture: Taught Today' });
  await lr.getByRole('button', { name: 'Not a program' }).click(); await p.waitForTimeout(1500); await p.reload({ waitUntil: 'networkidle' });
  ok(await p.locator('.tu-sec', { hasText: 'Other events with no program' }).getByText('Living Room Lecture: Taught Today').count() === 0, 'a hidden event leaves the Tidy up list');
  ok(/Living Room Lecture: Taught Today\s*Not a program/.test((await p.locator('.tu-sec', { hasText: 'Hidden' }).innerText()).replace(/\s+/g, ' ')), 'and is listed under Hidden with its reason');
  const ts = p.locator('.tu-row').filter({ has: p.getByRole('link', { name: 'Test Symposium', exact: true }) });
  await ts.getByRole('button', { name: 'Cancelled' }).click(); await p.waitForTimeout(1500);
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  ok(await p.locator('tr', { hasText: 'Test Symposium' }).count() === 0, 'a hidden program leaves the Program Design front page');
  await p.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  for (const t of ['Taught Today', 'Test Symposium']) { await p.locator('.tu-sec', { hasText: 'Hidden' }).locator('.tu-row', { hasText: t }).getByRole('button', { name: /Show again/ }).click(); await p.waitForTimeout(1200); }
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  ok(await p.locator('tr', { hasText: 'Test Symposium' }).count() === 1, 'showing it again brings it back');
  const log = fs.readFileSync(__dirname + '/out/mock.log', 'utf8').split('\n').filter(l => /WROTE|APPENDED/.test(l));
  ok(!log.some(l => /Enrollment opens/i.test(l) && /Schedule|Event Details/.test(l)), 'nothing was written to the event’s own row');
  const pm = await b.newContext({ viewport: { width: 390, height: 844 } }); await pm.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const m = await pm.newPage(); await m.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  ok(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'phone width: no sideways scroll');
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
