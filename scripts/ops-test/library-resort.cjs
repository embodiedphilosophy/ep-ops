// Website › Course Library › Re-sort into the categories (Dec 19 2026) in a browser, on the mock: entries made from programs open the
// fold (no kind yet), Suggest fills a category, kind and topics for each, staff change one, untick one, save the ticked ones, the
// entries carry the new names (and their form shows Category chips), a second look shows nothing left to change, phone width.
// Fresh run.sh, `source env.sh`. Nothing reaches the website: no entry is live, so no catalog row is written.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', OUT = __dirname + '/out';
let bad = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) bad++; };
const api = (body) => fetch(BASE + '/api/ops/library', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${cookie}` }, body: JSON.stringify(body) }).then(r => r.json());
(async () => {
  const made = [];
  for (const [series, title, track] of [['rs-cert', 'Awakened Body Certificate', 'EVENT'], ['rs-bud', 'Buddhist Psychology: the Tibetan Bardo', 'EVENT'], ['rs-mm', 'Meditation Mondays 2027', 'MM']]) {
    const j = await api({ action: 'entry_for', series, title, track, teachers: '', start: '2027-02-01' });
    made.push(j.offering?.offering_id || j.id || j.entry?.offering_id);
  }
  ok(made.every(Boolean), 'three entries made from programs');
  const b = await chromium.launch();
  for (const [w, h] of [[1366, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
    const p = await c.newPage();
    p.on('pageerror', e => { console.log('PAGE ERROR', e.message); bad++; });
    await p.goto(BASE + '/ops/course-library', { waitUntil: 'networkidle' });
    const fold = p.locator('details', { hasText: 'Re-sort into the categories' });
    if (w > 400) {
      ok(await fold.evaluate(d => d.open), 'the fold is open while courses have no kind');
      ok(/Meditation Pass · Wisdom School · Sādhana School · Seasonal Sādhanas · Learning Pathways · Specialization · Special Events · On Demand Courses/.test(await fold.innerText()), 'it names the eight categories');
      await fold.getByRole('button', { name: 'Suggest for every course' }).click();
      const cert = fold.locator('.ops-resort-list li', { hasText: 'Awakened Body Certificate' });
      await cert.waitFor();
      ok(await cert.getByLabel('Category').inputValue() === 'specialization', 'the certificate is suggested as Specialization');
      ok(await cert.getByLabel('Kind').inputValue() === 'Certificate Programs', '…kind Certificate Programs');
      const bud = fold.locator('.ops-resort-list li', { hasText: 'Buddhist Psychology' });
      ok(await bud.getByRole('button', { name: 'Buddhism', pressed: true }).count() === 1, 'Buddhism suggested from the title');
      await bud.getByRole('button', { name: 'Western Philosophy' }).click();
      await bud.getByLabel('Kind').selectOption('Workshop');
      const mm = fold.locator('.ops-resort-list li', { hasText: 'Meditation Mondays 2027' });
      ok(await mm.getByLabel('Category').inputValue() === 'meditation_pass' && await mm.getByLabel('Kind').inputValue() === 'Live Online', 'Meditation Mondays → Meditation Pass, Live Online');
      await mm.getByRole('checkbox').uncheck();
      await p.screenshot({ path: OUT + '/library-resort.png', fullPage: true });
      p.once('dialog', d => d.accept());
      await fold.getByRole('button', { name: /Save the ticked ones \(2\)/ }).click();
      await fold.getByText(/Re-sorted 2 courses/).waitFor();
      ok(true, 'saved the two ticked');
      const look = await api({ action: 'resort_look' });
      const r = id => look.rows.find(x => x.id === id);
      ok(r(made[0]).programme === 'specialization' && !r(made[0]).changed, 'the certificate now carries Specialization and needs nothing more');
      ok(r(made[1]).before.kind === 'Workshop' && r(made[1]).before.topics.includes('Western Philosophy') && r(made[1]).before.topics.includes('Buddhism'), 'staff’s own kind and topic were kept');
      ok(r(made[2]).before.kind === '', 'the unticked one was left alone');
      await p.goto(BASE + '/ops/programs/library/' + made[0], { waitUntil: 'networkidle' });
      ok(await p.getByRole('radiogroup', { name: 'Category' }).getByRole('button', { name: 'Specialization', pressed: true }).count() === 1, 'its form shows the Category chips with Specialization on');
      ok(await p.getByRole('button', { name: 'Somatic Approaches' }).count() === 1, 'the form offers the new topics');
    } else {
      await fold.evaluate(d => { d.open = true; });
      await fold.getByRole('button', { name: /Suggest/ }).click();
      await fold.locator('.ops-resort-list li').first().waitFor();
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll at 390px');
      await p.screenshot({ path: OUT + '/library-resort-phone.png', fullPage: true });
    }
    await c.close();
  }
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
