// Tidy up: programs labelled with a program's name (here Meditation Pass) but not inside it are filed under it in one go. Only links change. Fresh run.sh.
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
  const make = async (name, start) => {
    await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Design a new program' }).click();
    await p.fill('#pg-name', name); await p.selectOption('#pg-track', 'EVENT'); await p.fill('#pg-start', start); await p.fill('#pg-count', '3');
    await p.getByLabel('Set it up now, teachers later').check().catch(() => {});
    await p.getByRole('button', { name: /^Add 3 sessions/ }).click();
    await p.waitForURL(/\/ops\/programs\/P-|\/ops\/programs\/[a-z0-9-]+\d/, { timeout: 60000 });
    const key = decodeURIComponent(p.url().split('?')[0].split('/').pop());
    const st = await p.evaluate(async k => (await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'category', key: k, category: 'meditation' }) })).status, key);
    return st;
  };
  await make('Mondays January', '2027-01-04'); await make('Mondays February', '2027-02-01');
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'New program made of parts' }).click();
  await p.fill('[aria-label="Name of the program"]', 'Meditation Pass'); await p.getByRole('button', { name: 'Make it' }).click();
  await p.waitForURL(/\/ops\/programs\/meditation-pass/, { timeout: 30000 });
  const sec = p.locator('.tu-sec', { hasText: /Labelled “Meditation Pass”/ });
  let n = 0;
  for (let i = 0; i < 8 && !n; i++) { await p.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' }); n = await sec.count(); if (!n) await p.waitForTimeout(8000); }
  ok(n === 1 && /not inside it/.test(await sec.innerText()) && /Mondays January/.test(await sec.innerText()), 'programs labelled Meditation Pass but not inside it are listed together', await p.locator('.tu').innerText().then(t => t.slice(0, 200)));
  await sec.getByRole('button', { name: /^Make all 3 parts of Meditation Pass/ }).click(); await p.waitForTimeout(2500);
  await p.reload({ waitUntil: 'networkidle' });
  ok(await p.locator('.tu-sec', { hasText: /Labelled “Meditation Pass”/ }).count() === 0, 'once filed, the section goes');
  let row = '';
  for (let i = 0; i < 8; i++) { await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' }); row = (await p.locator('tr', { hasText: /^\s*▾?\s*Meditation Pass/ }).first().innerText().catch(() => '')).replace(/\s+/g, ' '); if (/2 parts/.test(row)) break; await p.waitForTimeout(6000); }
  ok(/Program · 2 parts/.test(row), 'the front page shows its 2 coming parts (the December month has already run)', row);
  const rows = (await p.locator('.ph-table tbody tr').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').replace(/[▸▾]\s*/g, ''));
  const i = rows.findIndex(t => t.startsWith('Meditation Pass'));
  ok(i >= 0 && rows[i + 1]?.startsWith('↳ Mondays') && rows[i + 2]?.startsWith('↳ Mondays'), 'with the months nested under it', rows.slice(i, i + 3).join(' || '));
  await p.goto(`${BASE}/ops/programs/meditation-pass`, { waitUntil: 'networkidle' });
  const mpText = (await p.locator('.pc-parts').innerText()).replace(/\s+/g, ' ');
  ok(/Parts · 3/.test(mpText) && /Meditation Mondays: December/.test(mpText) && !/no sessions found/.test(mpText), 'its own page holds all 3, the weekly month included, with its sessions counted', mpText.slice(0, 300));
  const log = fs.readFileSync(__dirname + '/out/mock.log', 'utf8').split('\n').filter(l => /WROTE|APPENDED/.test(l));
  ok(!log.some(l => /Parent Program/.test(l) && !/\[\["Parent Program"\]\]/.test(l)), "no program was written into the sheet (only the column heading may appear)");
  const pm = await b.newContext({ viewport: { width: 390, height: 844 } }); await pm.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const m = await pm.newPage(); await m.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  ok(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'phone width: no sideways scroll');
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
