// Wisdom School: "Included" in the Curriculum (the Meditation Pass for everyone, the Plus Library of Learning Pathways), a new pathway's note that it
// joins the Plus library when it ends, and Program Details › Tiers (a starting point, saved, kept, refused without a name; none suggested elsewhere).
// Fresh mock: bash scripts/ops-test/run.sh. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const post = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, [url, body]);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  await post(p, '/api/ops/program', { action: 'container', name: 'Meditation Pass' });
  const ws = (await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School 2027' })).j.series;
  const other = (await post(p, '/api/ops/program', { action: 'container', name: 'Retreat Season' })).j.series;
  await post(p, '/api/ops/program', { action: 'foundation', series: ws, changes: { curriculum: [{ id: 'a', type: 'course', title: 'Astrology', description: '', modules: [{ id: 'm1', title: '' }] }] } });
  await p.goto(`${BASE}/ops/programs/${ws}?step=2`, { waitUntil: 'networkidle' });
  const inc = p.locator('.cu-incl');
  ok(await inc.count() === 1 && /Everyone gets the Meditation Pass/.test(await inc.innerText()), 'Included: the Meditation Pass for everyone');
  const site = await p.evaluate(() => fetch('/api/ops/site?tab=pathways').then(r => r.json()));
  const n = (site.rows || []).filter(r => String(r.values?.title || '').trim() && !/^(false|no|0)$/i.test(String(r.values?.publish ?? '').trim())).length;
  if (n) ok(new RegExp(`Wisdom School Plus adds the Library: ${n} Learning Pathway${n === 1 ? "" : "s"}`).test(await inc.innerText()) && /settings\?view=website&s=pathways/.test(await inc.locator('a').last().getAttribute('href')), `Included: the Plus Library of ${n} pathways, linked to where they’re edited`);
  else ok(!/Plus adds the Library/.test(await inc.innerText()), 'no Library line when the mock has no pathways (the line counts the published ones)');
  ok(/joins the Wisdom School Plus library/.test(await p.locator('.cu-row', { hasText: '' }).first().innerText()), 'a new pathway says it joins the Plus library when it ends');
  ok(await p.locator('.cu-sec h3').count() === 1, 'the Library is not a row in the Curriculum');
  // Tiers
  await p.goto(`${BASE}/ops/programs/${ws}?step=1`, { waitUntil: 'networkidle' });
  const tr = p.locator('.tr');
  ok(await tr.locator('.tr-row').count() === 2 && /starting point/.test(await tr.innerText()), 'Tiers starts from Wisdom School and Wisdom School Plus, not saved yet');
  ok(await tr.locator('[aria-label="Tier 2 price"]').inputValue() === '$497' && /Library/.test(await tr.locator('[aria-label="What tier 2 includes"]').inputValue()), 'Plus is $497 and adds the Library');
  await tr.locator('[aria-label="Tier 1 price"]').fill('$197 a year');
  await tr.getByRole('button', { name: 'Save' }).click();
  await p.waitForFunction(() => /Saved/.test(document.querySelector('.tr .pf-saved')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  await p.goto(`${BASE}/ops/programs/${ws}?step=1`, { waitUntil: 'networkidle' });
  ok(await p.locator('.tr [aria-label="Tier 1 price"]').inputValue() === '$197 a year' && !/starting point/.test(await p.locator('.tr').innerText()), 'saved and kept after a reload');
  const bad = await post(p, '/api/ops/program', { action: 'tiers', series: ws, tiers: [{ name: '', price: '$5', includes: 'x' }] });
  ok(bad.status === 400, 'a tier with no name is refused');
  await p.goto(`${BASE}/ops/programs/${other}?step=1`, { waitUntil: 'networkidle' });
  ok(await p.locator('.tr .tr-row').count() === 0, 'another program starts with no tiers');
  await p.goto(`${BASE}/ops/programs/${other}?step=2`, { waitUntil: 'networkidle' });
  ok(await p.locator('.cu-incl').count() === 0, 'and nothing Included');
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(`${BASE}/ops/programs/${ws}?step=1`, { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll at phone width');
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
