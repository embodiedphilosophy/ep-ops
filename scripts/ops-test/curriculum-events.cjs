// Program Design › a program with no sessions of its own, after parts (Jacob, 17 Dec 2026): no Parts panel and no "part of" picker; the
// Curriculum is the one list and each row can be the real event, its date and time set there (writes go to the mock sheet through the same calls as
// the event's own page); a Learning Pathway's module count; a made-up "Learning Pathway" kind is the real one; the launch date sits in Program
// Details; Launch & plan lists the dated events, no parts; an empty program can be deleted. Fresh mock: bash scripts/ops-test/run.sh. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', OUT = __dirname + '/out';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const post = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, [url, body]);
const said = (p, re) => p.waitForFunction(r => new RegExp(r).test(document.querySelector('.cu .pf-saved')?.textContent || ''), re, { timeout: 15000 }).then(() => true).catch(() => false);
const clear = p => p.evaluate(() => { const s = document.querySelector('.cu .pf-saved'); if (s) s.textContent = ''; });
const log = () => fs.readFileSync(OUT + '/mock.log', 'utf8');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  const mk = await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School: The Attention Project' });
  const slug = mk.j.series, url = `${BASE}/ops/programs/${encodeURIComponent(slug)}`;
  ok(mk.status === 200, 'made the program', JSON.stringify(mk));
  // No parts anywhere on its page
  await p.goto(`${url}?step=2`, { waitUntil: 'networkidle' });
  const txt = await p.locator('main.ops').innerText();
  ok(!/Parts ·|Make part|Add a program as a part|In each part|Shared by every part|On its own/.test(txt), 'no Parts panel, part picker or part notes', txt.slice(0, 400));
  ok(await p.locator('nav.pd-rail a').count() === 8, 'all eight steps open from the rail (Launch & plan is part of Program Details)');
  // A lecture row, put on the schedule from the Curriculum
  await p.getByRole('button', { name: 'A lecture' }).click(); await said(p, 'Saved'); await clear(p);
  await p.locator('.cu-title').first().fill('The Scattered Mind'); await p.locator('.cu-desc').first().click(); await said(p, 'Saved'); await clear(p);
  await p.getByRole('button', { name: 'Add to the schedule' }).click();
  const trackOpts = await p.locator('.cu-adding select option').allInnerTexts();
  ok(trackOpts.length > 0, 'the track menu offers the schedule’s tracks', trackOpts.join(','));
  await p.locator('.cu-adding input[type=date]').fill('2027-01-12'); await p.locator('.cu-adding .cu-time').fill('7pm ET');
  await p.getByRole('button', { name: 'Put it on the schedule' }).click();
  ok(await said(p, 'On the schedule as E'), 'the row is put on the schedule', await p.locator('.cu .pf-saved').innerText());
  const sid = (await p.locator('.cu .pf-saved').innerText()).match(/E\d+/)?.[0];
  ok(/APPENDED|WROTE/.test(log()) && log().includes('The Scattered Mind'), 'the new event was written to the (mock) Schedule tab');
  await clear(p);
  // Reload: the row holds its event, with date and time
  await p.goto(`${url}?step=2`, { waitUntil: 'networkidle' });
  ok(await p.locator('.cu-old').count() === 0, 'no Save note: the row already holds its event');
  const dv = await p.locator('.cu-when input[type=date]').first().inputValue(), dt = await p.locator('.cu-on').first().innerText(); ok(dv === '2027-01-12' && /12 Jan 2027/.test(dt), 'the row shows its date', dv + ' / ' + dt);
  ok(await p.locator('.cu-when .cu-time').first().inputValue() === '7pm ET', 'and its time');
  // Move it and change its time from the row
  await p.locator('.cu-when input[type=date]').first().fill('2027-01-19'); await p.locator('.cu-title').first().click();
  ok(await said(p, 'Moved to 2027-01-19'), 'changing the date moves the event', await p.locator('.cu .pf-saved').innerText()); await clear(p);
  await p.locator('.cu-when .cu-time').first().fill('6pm ET'); await p.locator('.cu-title').first().click();
  ok(await said(p, 'Saved'), 'changing the time saves it', await p.locator('.cu .pf-saved').innerText());
  await p.goto(`${BASE}/ops/programs/${sid}`, { waitUntil: 'networkidle' });
  ok(/19 Jan/.test(await p.locator('main.ops').innerText()), 'the event’s own page has the new date');
  // A made-up "Learning Pathway" kind is the real one, with modules and a count
  await p.goto(`${url}?step=2`, { waitUntil: 'networkidle' });
  await p.locator('.cu-start select').selectOption('__new'); await p.locator('.cu-start').getByRole('button', { name: 'Add' }).click();
  await p.locator('[aria-label="Name of the new kind"]').fill('Learning Pathway'); await p.getByRole('button', { name: 'Add kind' }).click(); await said(p, 'Saved'); await clear(p);
  const heads = await p.locator('.cu-sec h3').allInnerTexts();
  ok(heads.some(h => /^Learning Pathways · 1/.test(h)) && heads.length === 2, 'naming a new kind “Learning Pathway” makes the real one', heads.join(' | '));
  const lp = p.locator('.cu-sec', { hasText: 'Learning Pathways' }).locator('.cu-row');
  await lp.locator('.cu-title').fill('Astrology'); await lp.locator('.cu-desc').click(); await said(p, 'Saved'); await clear(p);
  ok(await lp.locator('.cu-count b').innerText() === '4', 'it starts with 4 modules');
  for (let i = 0; i < 2; i++) { await lp.getByRole('button', { name: 'One module more' }).click(); await said(p, 'Saved'); await clear(p); }
  await lp.getByRole('button', { name: 'One module fewer' }).click(); await said(p, 'Saved'); await clear(p);
  await p.goto(`${url}?step=2`, { waitUntil: 'networkidle' });
  const lp2 = p.locator('.cu-sec', { hasText: 'Learning Pathways' }).locator('.cu-row');
  ok(await lp2.locator('.cu-count b').innerText() === '5' && await lp2.locator('.cu-mods li').count() === 5, 'the module count is kept: 5');
  const kinds = await p.locator('.cu-row').first().locator('select.cu-kind option').allInnerTexts();
  ok(kinds.filter(k => /learning pathway/i.test(k)).length === 1, 'Learning pathway is offered once', kinds.join(','));
  await p.screenshot({ path: `${OUT}/curriculum-events-1440.png`, fullPage: true });
  // Dates live in Program Details: the start date, and the launch dates worked out from it; Launch & plan is gone from the rail
  await p.goto(`${url}?step=1`, { waitUntil: 'networkidle' });
  ok(await p.locator('#pc-start').count() === 1 && /Choose the start date/.test(await p.locator('.cd').innerText()), 'Program Details asks for the start date');
  ok(!(await p.locator('nav.pd-rail').innerText()).includes('Launch & plan'), 'Launch & plan is no longer in the rail');
  await p.locator('#pc-start').fill('2027-01-12');
  const cd = (await p.locator('.cd').innerText()).replace(/\s+/g, ' ');
  ok(/Weekly Scaffolding newsletter .*Thu,? 12 Nov 2026 · 61 days before/.test(cd) && /Ads and emails .*Tue,? 22 Dec 2026 · 21 days before/.test(cd), 'the newsletter from 2 months before, ads and emails from 3 weeks before', cd.slice(0, 400));
  await p.locator('[aria-label="Ads and emails"]').fill('2026-12-30');
  ok(/need to start by Tue,? 29 Dec 2026/.test(await p.locator('.cd').innerText()), 'ads and emails later than 2 weeks before are flagged');
  await p.locator('.cd').getByRole('button', { name: 'Save' }).click(); await p.waitForTimeout(1500);
  ok(/at least 14 days before/.test(await p.locator('.cd').innerText()), 'and refused on save');
  await p.locator('[aria-label="Ads and emails"]').fill('2026-12-15');
  ok(/moved by hand/.test(await p.locator('.cd').innerText()), 'a date moved by hand says so, with a way back');
  await p.locator('.cd').getByRole('button', { name: 'Save' }).click(); await p.waitForTimeout(1500);
  await p.goto(`${url}?step=0`, { waitUntil: 'networkidle' });
  ok(await p.locator('#pc-start').inputValue() === '2027-01-12' && await p.locator('[aria-label="Ads and emails"]').inputValue() === '2026-12-15', 'kept after a reload; the old Launch & plan address opens Program Details');
  await p.goto(`${url}?step=7`, { waitUntil: 'networkidle' });
  const pr = (await p.locator('.pd-body').innerText()).replace(/\s+/g, ' ');
  ok(/starts Tue,? 12 Jan 2027/.test(pr) && /newsletter tells people from Thu,? 12 Nov 2026/.test(pr) && /ads and emails from Tue,? 15 Dec 2026/.test(pr), 'Promotion shows the dates', pr.slice(0, 300));
  // Taking a row with an event out of the Curriculum leaves the event on the schedule
  await p.goto(`${url}?step=2`, { waitUntil: 'networkidle' });
  await p.locator('.cu-sec', { hasText: 'Lectures' }).locator('.cu-row').first().getByRole('button', { name: 'Remove' }).click(); await said(p, 'Saved');
  await p.goto(`${url}?step=2`, { waitUntil: 'networkidle' });
  ok(await p.locator('.cu-sec', { hasText: 'Lectures' }).count() === 0, 'the row is gone and does not come back');
  await p.goto(`${BASE}/ops/programs/${sid}`, { waitUntil: 'networkidle' });
  ok(/The Scattered Mind/.test(await p.locator('main.ops').innerText()), 'its event is still on the schedule');
  // An empty program can be deleted; one with something in it can't
  const empty = await post(p, '/api/ops/program', { action: 'container', name: 'Monthly Lectures' });
  await p.goto(`${BASE}/ops/programs/${empty.j.series}?step=1`, { waitUntil: 'networkidle' });
  ok(await p.getByRole('button', { name: 'Delete this program' }).count() === 1, 'an empty program offers Delete');
  await p.getByRole('button', { name: 'Delete this program' }).click(); await p.waitForURL(/\/ops\/programs$/, { timeout: 10000 }).catch(() => {});
  const gone = await post(p, '/api/ops/program', { action: 'delete-program', series: empty.j.series });
  ok(gone.status === 404, 'it is deleted', JSON.stringify(gone));
  const kept = await post(p, '/api/ops/program', { action: 'delete-program', series: slug });
  ok(kept.status === 409, 'a program with rows in its Curriculum is not deleted', JSON.stringify(kept));
  await p.goto(`${url}?step=1`, { waitUntil: 'networkidle' });
  ok(await p.getByRole('button', { name: 'Delete this program' }).count() === 0, 'and offers no Delete');
  // The program list: no Tidy-up parts sections
  await p.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  const tu = await p.locator('main.ops').innerText();
  ok(!/really parts of another|but not inside it/.test(tu) && /Kind and short description/.test(tu), 'Tidy up keeps its other sections, without the parts ones');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${url}?step=2`, { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll at phone width');
  await p.screenshot({ path: `${OUT}/curriculum-events-390.png`, fullPage: true });
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
