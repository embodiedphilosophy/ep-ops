// A program made of parts, edited where you see it (Container.js, PartsEdit.js): make parts on the program's own page, move an event into a
// part and back, and two programs can each have a part with the same name. Only links change. Fresh run.sh.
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
  const container = async name => {
    await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'New program made of parts' }).click();
    await p.fill('[aria-label="Name of the program"]', name); await p.getByRole('button', { name: 'Make it' }).click();
    await p.waitForURL(/\/ops\/programs\/[a-z0-9-]+$/, { timeout: 30000 });
    return p.url();
  };
  const home = await container('Wisdom School Test');
  // attach the first lone event to it, from Tidy up
  await p.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  const lone = p.locator('.tu-sec', { hasText: /Other events with no program/ }).locator('li.tu-row').first();
  const evTitle = (await lone.locator('a, div > :first-child').first().innerText()).trim();
  await lone.locator('select[aria-label="Which program it belongs to"]').selectOption({ label: 'Wisdom School Test' });
  await lone.getByRole('button', { name: 'Attach' }).click(); await p.waitForTimeout(2500);
  const panel = () => p.locator('.pc-parts').innerText().then(t => t.replace(/\s+/g, ' '));
  let t = '';
  for (let i = 0; i < 6; i++) { await p.goto(home, { waitUntil: 'networkidle' }); t = await panel(); if (t.includes(evTitle)) break; await p.waitForTimeout(4000); }
  ok(/Parts · 0/.test(t) && /Make the parts below/.test(t) && t.includes(evTitle), 'with no parts, the page says to make parts and lists the attached event', t.slice(0, 260));
  // make a part right there
  await p.fill('[aria-label="Name of the new part"]', 'Monthly Lectures'); await p.getByRole('button', { name: 'Make part' }).click();
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(2500); t = await panel(); if (/Parts · 1/.test(t)) break; await p.reload({ waitUntil: 'networkidle' }); }
  ok(/Parts · 1/.test(t) && /Monthly Lectures/.test(t) && /Not in a part yet · 1/.test(t), 'a part is made on the page, and the event waits under “Not in a part yet”', t.slice(0, 300));
  // move the event into the part
  await p.locator('.pc-parts > .pc-part, .pc-parts .pc-ev').filter({ hasText: evTitle }).first().locator('select[aria-label="Move this event to"]').selectOption({ label: 'Monthly Lectures' });
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(2500); t = await panel(); if (!/Not in a part yet/.test(t)) break; await p.reload({ waitUntil: 'networkidle' }); }
  const box = (await p.locator('.pc-partbox', { hasText: 'Monthly Lectures' }).innerText()).replace(/\s+/g, ' ');
  ok(box.includes(evTitle) && /1 event/.test(box) && !/Not in a part yet/.test(t), 'Move to puts the event inside the part', box);
  await p.screenshot({ path: __dirname + '/out/partsedit.png', fullPage: true });
  // and back up to the program
  await p.locator('.pc-partbox .pc-ev', { hasText: evTitle }).locator('select[aria-label="Move this event to"]').selectOption({ label: 'Wisdom School Test (no part)' });
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(2500); t = await panel(); if (/Not in a part yet · 1/.test(t)) break; await p.reload({ waitUntil: 'networkidle' }); }
  ok(/Not in a part yet · 1/.test(t), 'and back up to the program', t.slice(0, 300));
  // a second program can have its own "Monthly Lectures"
  await container('Wisdom School Other');
  await p.fill('[aria-label="Name of the new part"]', 'Monthly Lectures'); await p.getByRole('button', { name: 'Make part' }).click();
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(2500); t = await panel(); if (/Parts · 1/.test(t)) break; await p.reload({ waitUntil: 'networkidle' }); }
  ok(/Parts · 1/.test(t) && /Monthly Lectures/.test(t), 'two programs can each have a part with the same name', t.slice(0, 200));
  const log = fs.readFileSync(__dirname + '/out/mock.log', 'utf8').split('\n').filter(l => /WROTE|APPENDED/.test(l));
  ok(!log.some(l => /Schedule/.test(l) && !/Change Log/.test(l)), 'nothing was written to the Master Schedule', log.slice(0, 3).join('\n'));
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
