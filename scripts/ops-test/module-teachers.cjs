// Program Design › Curriculum: who teaches each module (Dec 18 2026). Add a teacher from the faculty list, Save, and the module and the
// Teachers list beside it show them; take them off again; someone else's change in between is not overwritten; phone width.
// Fresh mock: bash scripts/ops-test/run.sh. Mock only (the writes go to the mock sheet).
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', OUT = __dirname + '/out', PROG = 'P-ws-inner-pilgrimage';
let fails = 0; const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : String(d).slice(0, 400)); if (!c) fails++; };
const said = p => p.waitForFunction(() => /Saved|Someone changed|Couldn/.test(document.querySelector('.ps-list .pf-saved')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(`${BASE}/ops/programs/${PROG}?step=2`, { waitUntil: 'networkidle' });
  const mod = p.locator('.ps-mod').nth(1), id = (await mod.getAttribute('id')).replace('mod-', '');
  ok(await mod.locator('.ps-teachers .fp').count() === 1, 'each module has a teacher box');
  const before = await mod.locator('.fp-chip').allInnerTexts();
  // Add Nataraj from the faculty list
  await mod.locator('.ps-teachers input').fill('Nataraj Chaitanya'); await mod.locator('.ps-teachers input').press('Enter');
  ok(await mod.getByRole('button', { name: 'Save teachers' }).count() === 1, 'a change offers Save teachers');
  await mod.getByRole('button', { name: 'Save teachers' }).click(); await said(p);
  ok(/Saved/.test(await p.locator('.ps-list .pf-saved').innerText()), 'saved', await p.locator('.ps-list .pf-saved').innerText());
  let chips = []; for (let i = 0; i < 20; i++) { await p.waitForTimeout(1500); chips = await p.locator(`#mod-${id} .fp-chip`).allInnerTexts(); if (chips.some(c => /Nataraj/.test(c))) break; }
  ok(chips.some(c => /Nataraj/.test(c)), 'the module shows the new teacher after the save', JSON.stringify(chips));
  ok(/Nataraj Chaitanya/.test(await p.locator('.ps-teach').innerText()), 'the Teachers list beside it has them too');
  ok(/Teachers & Hosts/.test(fs.readFileSync(OUT + '/mock.log', 'utf8')), 'written to the (mock) sheet’s Teachers & Hosts');
  // Someone else changes it while this page is open: not overwritten
  const m2 = p.locator(`#mod-${id}`);
  await m2.locator('.ps-teachers input').fill('Floss Harry'); await m2.locator('.ps-teachers input').press('Enter');
  const other = await p.evaluate(async i => { const g = await (await fetch(`/api/ops/event?id=${i}`)).json(); const r = await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: i, changes: { 'Teachers & Hosts': 'Tova Olsson' }, before: { 'Teachers & Hosts': g.values['Teachers & Hosts'] } }) }); return r.status; }, id);
  await m2.getByRole('button', { name: 'Save teachers' }).click(); await said(p);
  ok(other === 200 && /Someone changed/.test(await p.locator('.ps-list .pf-saved').innerText()), 'someone else’s change in between is not overwritten', await p.locator('.ps-list .pf-saved').innerText());
  // Take everyone off: back to no teacher
  await p.reload({ waitUntil: 'networkidle' });
  let n = 0; for (let i = 0; i < 20; i++) { n = await p.locator(`#mod-${id} .fp-chip`).count(); if (n && /Tova/.test(await p.locator(`#mod-${id} .ps-teachers`).innerText())) break; await p.waitForTimeout(1500); await p.reload({ waitUntil: 'networkidle' }); }
  for (const x of await p.locator(`#mod-${id} .fp-chip button[aria-label^="Take"]`).all()) await p.locator(`#mod-${id} .fp-chip button[aria-label^="Take"]`).first().click();
  await p.locator(`#mod-${id}`).getByRole('button', { name: 'Save teachers' }).click(); await said(p);
  ok(/Saved/.test(await p.locator('.ps-list .pf-saved').innerText()), 'taking every teacher off saves too', await p.locator('.ps-list .pf-saved').innerText());
  ok(before !== null && !errs.length, 'no page errors', errs.join(' | '));
  await p.screenshot({ path: OUT + '/module-teachers.png' });
  const m = await b.newContext({ viewport: { width: 390, height: 900 } }); await m.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const q = await m.newPage(); await q.goto(`${BASE}/ops/programs/${PROG}?step=2`, { waitUntil: 'networkidle' });
  ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'phone: no sideways scroll');
  await q.screenshot({ path: OUT + '/module-teachers-phone.png' });
  await b.close(); console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
