// Programming → programs: add a program of several sessions, name its modules, change a setting for every
// session, add one more session; then open an existing series (sadhana-fall-2026) as one program.
// Writes go to the mock; check out/mock.log (WROTE …'Schedule' / 'Event Details', Change Log appends).
const { chromium } = require('./pw.cjs');
const cookie = require('fs').readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const api = (p, body) => p.evaluate(async b => { const r = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; }, body);
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await c.newPage();
  p.on('dialog', d => d.accept());
  p.on('pageerror', e => console.log('PAGE ERROR', e.message));

  // 1. An existing series shows as one program row
  await p.goto(`${BASE}/ops/events?all=1`, { waitUntil: 'networkidle' });
  const rows = await p.locator('.pg-name').allInnerTexts();
  ok(rows.filter(t => /Fall 2026 wk 6/.test(t)).length === 1, 'the Fall SS series is one row');

  // 2. Add a program through the form
  await p.locator('button', { hasText: 'Add a program' }).click();
  await p.fill('#pg-name', 'Spanda Kārikās: a close reading');
  await p.fill('#pg-parent', 'Wisdom School');
  await p.selectOption('#pg-track', 'EVENT');
  await p.fill('#pg-start', '2027-01-06');
  await p.fill('#pg-count', '4');
  await p.fill('#pg-teachers', 'Jacob Kyle');
  await p.fill('#pg-emails', 'jacob@embodiedphilosophy.com');
  ok(/Jan 27/.test(await p.locator('.ops-program-add').innerText()), 'preview shows the last session date');
  await p.locator('button', { hasText: 'Add 4 sessions' }).click();
  await p.waitForURL(/programs\/P-spanda/, { timeout: 15000 });
  await p.waitForSelector('.ops-modules li', { timeout: 15000 });
  ok(await p.locator('.ops-modules li').count() === 4, 'the Sessions tab lists 4 modules');

  // 3. Name two modules
  const li = p.locator('.ops-modules li');
  await li.nth(0).locator('input').first().fill('The vibration of awareness');
  await li.nth(0).locator('textarea').fill('We open the first section of the Spanda Kārikās.');
  await li.nth(1).locator('input').first().fill('Sleep, dream and waking');
  await p.locator('button', { hasText: 'Save 2 modules' }).click();
  await p.waitForSelector('.ops-program .bar .hint', { timeout: 15000 });
  ok(/Saved/.test(await p.locator('.ops-program .bar .hint').innerText()), 'modules saved');

  // 4. What the website will read: Public Title "Program: Module", Summary, Series
  const g = await p.evaluate(async () => (await fetch('/api/ops/program?series=spanda-karikas-a-close-reading-2027-01')).json());
  ok(g.sessions?.[0]?.values['Public Title'] === 'Spanda Kārikās: a close reading — The vibration of awareness', 'public title = title — module (title has a colon)');
  ok(g.sessions?.[0]?.values.Summary.startsWith('We open'), 'summary saved');
  ok(g.sessions?.[2]?.values['Public Title'] === 'Spanda Kārikās: a close reading', 'untitled module shows the program name');

  // 5. For every session: course host
  await p.locator('.ops-program nav a', { hasText: 'For every session' }).click();
  await p.fill('#ps-Course\\ Host', 'Floss Harry');
  await p.locator('button', { hasText: 'Save for every session' }).click();
  await p.waitForTimeout(2500);
  const g2 = await p.evaluate(async () => (await fetch('/api/ops/program?series=spanda-karikas-a-close-reading-2027-01')).json());
  ok(g2.sessions.every(s => s.values['Course Host'] === 'Floss Harry'), 'course host on every session');

  ok(g.shared?.['Parent Program'] === 'Wisdom School', 'part of Wisdom School');

  // 5b. Rename from the heading; part-of from For every session
  await p.goto(`${BASE}/ops/events?event=P-spanda-karikas-a-close-reading-2027-01&tab=sessions`, { waitUntil: 'networkidle' });
  ok(/Wisdom School/i.test(await p.locator('.ops-parent').innerText()), 'the program page shows what it falls under');
  await p.locator('h1.ops-title-edit button').click();
  await p.fill('.ops-title-form input', 'Spanda Kārikās Close Reading');
  await p.locator('button', { hasText: 'Save title' }).click();
  await p.waitForFunction(() => /Spanda Kārikās Close Reading/.test(document.querySelector('h1.ops-name')?.innerText || ''), null, { timeout: 15000 });
  const g3 = await p.evaluate(async () => (await fetch('/api/ops/program?series=spanda-karikas-a-close-reading-2027-01')).json());
  ok(g3.sessions.every(s => s.values['Program Name'] === 'Spanda Kārikās Close Reading'), 'title renamed on every session');
  ok(g3.sessions[0].values['Public Title'] === 'Spanda Kārikās Close Reading: The vibration of awareness', 'website title follows the rename');
  ok(g3.sessions.every(s => s.values['Parent Program'] === 'Wisdom School'), 'part of is kept');
  await p.locator('.ops-program nav a', { hasText: 'For every session' }).click();
  await p.fill('#ps-Parent\\ Program', 'Sādhana School');
  await p.locator('button', { hasText: 'Save for every session' }).click();
  await p.waitForTimeout(2500);
  const g4 = await p.evaluate(async () => (await fetch('/api/ops/program?series=spanda-karikas-a-close-reading-2027-01')).json());
  ok(g4.sessions.every(s => s.values['Parent Program'] === 'Sādhana School'), 'part of changed for every session');
  ok(g4.sessions[0].values['Public Title'] === 'Spanda Kārikās Close Reading: The vibration of awareness', 'part of leaves the website title alone');

  // 5c. One session's own course host (Modules row), the rest keep the program's
  await p.goto(`${BASE}/ops/programs/P-spanda-karikas-a-close-reading-2027-01?tab=sessions`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.ops-modules li', { timeout: 15000 });
  await p.locator('.ops-modules li').nth(1).locator('input[aria-label="Session 2 course host"]').fill('Jacob Kyle');
  await p.locator('button', { hasText: 'Save 1 module' }).click();
  await p.waitForFunction(() => /Saved/.test(document.querySelector('.ops-program .bar .hint')?.innerText || ''), null, { timeout: 15000 });
  const g5 = await p.evaluate(async () => (await fetch('/api/ops/program?series=spanda-karikas-a-close-reading-2027-01')).json());
  ok(g5.sessions[1].values['Course Host'] === 'Jacob Kyle', 'session 2 has its own host');
  ok(g5.sessions.filter((s, i) => i !== 1).every(s => s.values['Course Host'] === 'Floss Harry'), 'the other sessions keep the program host');
  ok(!g5.shared['Course Host'], 'the program-wide host shows blank now that sessions differ');
  // 5d. One list of sessions: the Modules editor, with each session's one-hour email (no separate table above it)
  await p.goto(`${BASE}/ops/programs/P-spanda-karikas-a-close-reading-2027-01?tab=sessions`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.ops-modules li', { timeout: 15000 });
  ok(await p.locator('.pg-sessions').count() === 0, 'no separate sessions table above the editor');
  await p.waitForFunction(() => [...document.querySelectorAll('.ops-modules .pg-hour')].length > 0 && ![...document.querySelectorAll('.ops-modules .pg-hour')].some(x => /Checking/.test(x.innerText)), null, { timeout: 15000 });
  ok(await p.locator('.ops-modules .pg-hour').count() === await p.locator('.ops-modules li').count(), 'every session row shows its one-hour email');
  ok(/Course host: Floss Harry \(the program’s\)/.test(await p.locator('.ops-modules li').first().locator('input[aria-label="Session 1 course host"]').getAttribute('placeholder')), 'a session with no own host says whose it falls back to');
  console.log('one-hour emails:', (await p.locator('.ops-modules .pg-hour').allInnerTexts()).slice(0, 3).join(' | '));
  // 5e. Overview: set the course host for every session again from the Links card
  await p.goto(`${BASE}/ops/programs/P-spanda-karikas-a-close-reading-2027-01`, { waitUntil: 'networkidle' });
  ok(/differs by session/.test(await p.locator('.pg-dl').first().innerText()), 'Overview says the host differs by session');
  await p.locator('.pg-dl button', { hasText: 'Change' }).click();
  await p.fill('.pg-host-form input', 'Floss Harry');
  await p.locator('.pg-host-form button', { hasText: 'Save for every session' }).click();
  await p.waitForTimeout(2500);
  const g6 = await p.evaluate(async () => (await fetch('/api/ops/program?series=spanda-karikas-a-close-reading-2027-01')).json());
  ok(g6.sessions.every(s => s.values['Course Host'] === 'Floss Harry'), 'Overview set the host on every session');

  // 6. Add a session (keeps the weekly rhythm)
  const r = await api(p, { action: 'add-session', series: 'spanda-karikas-a-close-reading-2027-01' });
  ok(r.date === '2027-02-03', `added session on ${r.date}`);
  // 7. Refusals
  ok((await api(p, { action: 'create', name: 'Dup', track: 'EVENT', start: '2026-12-01', count: 2, series: 'spanda-karikas-a-close-reading-2027-01' })).status === 400, 'a used series name is refused');
  ok((await api(p, { action: 'create', name: 'Past', track: 'EVENT', start: '2020-01-01', count: 2 })).status === 400, 'a past start is refused');
  ok((await api(p, { action: 'modules', series: 'spanda-karikas-a-close-reading-2027-01', modules: [{ id: 'E001', module: 'x' }] })).status === 400, 'a session from another program is refused');

  // 8. The new program on the list, as one row; the existing series drawer opens
  await p.goto(`${BASE}/ops/events?all=1`, { waitUntil: 'networkidle' });
  ok((await p.locator('.pg-name').allInnerTexts()).filter(t => /Spanda Kārikās Close Reading/.test(t)).length === 1, 'new program is one row');
  await p.goto(`${BASE}/ops/events?event=P-sadhana-fall-2026&tab=sessions`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.ops-modules li', { timeout: 15000 });
  ok(await p.locator('.ops-modules li').count() >= 5, 'existing series opens as a program');

  // Phone width
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${BASE}/ops/events?event=P-spanda-karikas-a-close-reading-2027-01&tab=sessions`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.ops-modules li', { timeout: 15000 });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll on a phone');
  await p.screenshot({ path: __dirname + '/out/program-phone.png', fullPage: false });
  await b.close();
})();
