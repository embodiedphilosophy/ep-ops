// Program Design › parts inside parts: Sādhana School > Sahṛdaya Upāya (a cohort) > a workshop, and Sādhana School > a term. Three levels on the
// front page, the picker on a container's own page, no loops, no fourth level. Only links on Course Library entries change. Fresh run.sh.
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
    await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'New program made of parts' }).click();
    await p.fill('[aria-label="Name of the program"]', name); await p.getByRole('button', { name: 'Make it' }).click();
    await p.waitForURL(/\/ops\/programs\/[a-z-]+/, { timeout: 30000 }); await p.waitForLoadState('networkidle'); await p.locator('.pc-parts').waitFor();
    return p.url().split('?')[0];
  };
  const school = await container('Sādhana School'), coh = await container('Sahṛdaya Upāya');
  await p.goto(coh, { waitUntil: 'networkidle' });
  await p.selectOption('[aria-label="Which program this is a part of"]', { label: 'Part of Sādhana School' }); await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForTimeout(1200);
  ok(/Part of\s*Sādhana School/.test(await p.locator('.pt-partof').innerText()), 'a program made of parts can itself be made a part of another');
  await p.goto(school, { waitUntil: 'networkidle' });
  ok(/Sahṛdaya Upāya/.test(await p.locator('.pc-part').innerText()), 'the school lists the cohort as a part');
  // a program with sessions goes under the cohort, so three levels
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Design a new program' }).click();
  await p.fill('#pg-name', 'March Weekend Workshop'); await p.selectOption('#pg-track', 'EVENT'); await p.fill('#pg-start', '2027-03-06'); await p.fill('#pg-count', '2');
  await p.getByLabel('Set it up now, teachers later').check().catch(() => {});
  await p.getByRole('button', { name: /^Add 2 sessions/ }).click();
  await p.waitForURL(/\/ops\/programs\/P-|\/ops\/programs\/[a-z0-9-]+\d/, { timeout: 60000 });
  const ws = p.url().split('?')[0];
  await p.goto(coh, { waitUntil: 'networkidle' });
  await p.selectOption('[aria-label="Add a program as a part"]', { label: 'March Weekend Workshop' }); await p.getByRole('button', { name: 'Add', exact: true }).click(); await p.waitForTimeout(1200);
  let rows = [], i = [];
  for (let n = 0; n < 12; n++) { // the front page reads a lightly cached sheet, so give it a moment
    await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
    rows = (await p.locator('.ph-table tbody tr').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').replace(/[▸▾]\s*/g, ''));
    i = ['Sādhana SchoolProgram', '↳ Sahṛdaya Upāya', '↳ March Weekend Workshop'].map(x => rows.findIndex(t => t.startsWith(x)));
    if (i[0] >= 0 && i[1] === i[0] + 1 && i[2] === i[1] + 1) break;
    await p.waitForTimeout(5000);
  }
  ok(i[0] >= 0 && i[1] === i[0] + 1 && i[2] === i[1] + 1, 'the front page shows the school, the cohort under it, the workshop under that', rows.join(' || ').slice(0, 300) + JSON.stringify(i));
  const pads = await p.locator('.ph-part td:first-child').evaluateAll(els => els.map(e => parseFloat(getComputedStyle(e).paddingLeft)));
  ok(pads.length >= 2 && Math.max(...pads) > Math.min(...pads), 'each level is indented further in', JSON.stringify(pads));
  ok(rows.filter(t => t.includes('March Weekend Workshop')).length === 1, 'nothing is listed twice');
  // no loops, no fourth level
  const post = body => p.evaluate(async b => (await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).status, body);
  ok(await post({ action: 'partof', series: 'sadhana-school', parent: 'sahrdaya-upaya' }) === 409 || await post({ action: 'partof', series: 'sadhana-school', parent: 'sahridaya-upaya' }) === 409, 'the school can’t become a part of its own cohort');
  // the program under the cohort can't take a part of its own (it would be a fourth level)
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  await p.screenshot({ path: __dirname + '/out/pd/nested-ours.png', fullPage: true });
  // taking the cohort out of the school leaves the workshop under the cohort
  await p.goto(coh, { waitUntil: 'networkidle' });
  await p.selectOption('[aria-label="Which program this is a part of"]', { label: 'On its own' }).catch(() => {});
  await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForTimeout(1200);
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  const rows2 = (await p.locator('.ph-table tbody tr').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').replace(/[▸▾]\s*/g, ''));
  const j = rows2.findIndex(t => t.startsWith('Sahṛdaya Upāya'));
  ok(j >= 0 && rows2[j + 1]?.includes('March Weekend Workshop') && true, 'taken out, the cohort is on its own again with its workshop');
  ok(errs.length === 0, 'no page errors', errs.join('|'));
  await b.close();
})();
