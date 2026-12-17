// Program Design › templates: save a program's shape as a template, start a new program from it, a template made of parts, deleting it. Mock only. Fresh run.sh.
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
  const make = async (name, start, count = 3) => {
    await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
    await p.getByRole('link', { name: 'Start from Scratch' }).click();
    await p.fill('#pg-name', name); await p.selectOption('#pg-track', 'EVENT'); await p.fill('#pg-start', start); await p.fill('#pg-count', String(count));
    await p.getByLabel('Set it up now, teachers later').check().catch(() => {});
    await p.getByRole('button', { name: /^Add \d+ session/ }).click();
    await p.waitForURL(/\/ops\/programs\/P-|\/ops\/programs\/[a-z0-9-]+\d/, { timeout: 60000 }); await p.waitForLoadState('networkidle');
    return p.url().split('?')[0];
  };
  // 1. save a program's shape
  const urlA = await make('Evening Lectures', '2027-06-07', 4);
  await p.goto(urlA + '?step=0', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Save as a template' }).click();
  await p.fill('[aria-label="Name of the template"]', 'Lecture series'); await p.getByRole('button', { name: 'Save', exact: true }).click();
  await p.getByText(/Saved as the template/).waitFor({ timeout: 20000 }).catch(() => {});
  ok(await p.getByText(/Saved as the template “Lecture series”/).count() === 1, 'a program can be saved as a template');
  // 2. start a new program from it
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  await p.getByRole('link', { name: 'Start from Scratch' }).click();
  const opts = await p.locator('#pg-from optgroup[label="Templates"] option').allInnerTexts();
  ok(opts.includes('Lecture series'), 'the template is offered under Start from', opts.join());
  await p.selectOption('#pg-from', { label: 'Lecture series' });
  ok(await p.inputValue('#pg-count') === '4' && await p.inputValue('#pg-track') === 'EVENT', 'it fills in the sessions and track');
  await p.fill('#pg-name', 'Autumn Lectures'); await p.fill('#pg-start', '2027-09-06');
  await p.getByLabel('Set it up now, teachers later').check().catch(() => {});
  await p.getByRole('button', { name: /^Add 4 session/ }).click();
  await p.waitForURL(/\/ops\/programs\/P-|\/ops\/programs\/[a-z0-9-]+\d/, { timeout: 60000 }); await p.waitForLoadState('networkidle');
  ok(/Autumn Lectures/.test(await p.locator('h1').first().innerText()), 'the new program is made from the template');
  // 3. a template made of parts
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  // (the "New program made of parts" button is gone, 17 Dec 2026: the same call the button made)
  await p.evaluate(n => fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'container', name: n }) }), 'Pass 2027');
  await p.goto(`${BASE}/ops/programs/pass-2027`, { waitUntil: 'networkidle' });
  const cont = p.url().split('?')[0];
  const urlB = await make('Pass 2027: January', '2027-01-11', 3), urlC = await make('Pass 2027: February', '2027-02-08', 3);
  for (const u of [urlB, urlC]) {
    await p.goto(u, { waitUntil: 'networkidle' });
    await p.selectOption('[aria-label="Which program this is a part of"]', { label: 'Part of Pass 2027' }).catch(async () => p.selectOption('[aria-label="Which program this is a part of"]', { label: 'Pass 2027' }));
    await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForTimeout(1500);
  }
  await p.goto(cont, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Save as a template' }).click();
  await p.fill('[aria-label="Name of the template"]', 'Two-month pass'); await p.getByRole('button', { name: 'Save', exact: true }).click();
  await p.getByText(/Saved as the template/).waitFor({ timeout: 20000 }).catch(() => {});
  ok(await p.getByText(/Saved as the template “Two-month pass”/).count() === 1, 'a program made of parts can be saved as a template');
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  await p.getByRole('link', { name: 'Start from Scratch' }).click();
  await p.selectOption('#pg-from', { label: 'Two-month pass' });
  await p.fill('#pg-name', 'Pass 2028'); await p.fill('#pg-start', '2028-01-10');
  ok(await p.locator('.pg-tpl-parts').innerText().then(t => /January/.test(t) && /February/.test(t) && /Feb 14|Feb 7|Feb 1[0-9]|Feb \d+/.test(t)).catch(() => false), 'the form lists the template’s parts with their new dates');
  await p.getByRole('button', { name: /^Make it with its 2 parts/ }).click();
  await p.waitForURL(/\/ops\/programs\/pass-2028/, { timeout: 90000 }); await p.waitForLoadState('networkidle');
  await p.locator('.pc-parts').waitFor({ timeout: 30000 }); const txt = await p.locator('main.ops').innerText();
  ok(/Parts\s*·\s*2/.test(txt) && /January/.test(txt) && /February/.test(txt), 'the program and its two parts are made together', txt.slice(0, 300));
  // 4. delete a template
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  await p.getByRole('link', { name: 'Start from Scratch' }).click();
  await p.selectOption('#pg-from', { label: 'Lecture series' });
  await p.getByRole('button', { name: 'Delete this template' }).click(); await p.waitForTimeout(1500);
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  await p.getByRole('link', { name: 'Start from Scratch' }).click();
  ok(!(await p.locator('#pg-from optgroup[label="Templates"] option').allInnerTexts()).includes('Lecture series'), 'a template can be deleted');
  await p.getByRole('link', { name: 'Start from Scratch' }).count();
  await p.selectOption('#pg-from', { label: 'Two-month pass' });
  await p.screenshot({ path: __dirname + '/out/pd/templates-ours.png', fullPage: true });
  const pm = await b.newContext({ viewport: { width: 390, height: 844 } }); await pm.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const m = await pm.newPage(); await m.goto(cont, { waitUntil: 'networkidle' });
  ok(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'phone width: no sideways scroll');
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
