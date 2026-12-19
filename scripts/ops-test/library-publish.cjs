// Course Library › one entry's form (Dec 19 2026, Jake): the publish button names every place it publishes to (the website, the member
// Library, Circle) and follows "Where it shows" and "In Circle, this is"; pressing it publishes the catalog row (website + member Library)
// and reports the Circle step on its own line (the mock has Circle writes off, so that step says so and the listing is still live);
// then the button reads "Update …". Phone width. Fresh run.sh, `source env.sh`. Nothing reaches Circle.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', OUT = __dirname + '/out';
let bad = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) bad++; };
const api = body => fetch(BASE + '/api/ops/library', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${cookie}` }, body: JSON.stringify(body) }).then(r => r.json());
(async () => {
  const made = await api({ action: 'entry_for', series: 'pub-test', title: 'Publish Test Certificate', track: 'EVENT', teachers: '', start: '2027-03-01' });
  const id = made.offering?.offering_id || made.id;
  ok(!!id, 'an entry to publish');
  const saved = await api({ action: 'save', id, changes: { programme: 'specialization', kind: 'Certificate Programs', card_label: 'Certificate Program', description: 'A test.', included: ['One thing'], circle_home: 'course', library: '' } });
  ok(!saved.error, 'filled in for publishing');
  const b = await chromium.launch();
  for (const [w, h] of [[1366, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
    const p = await c.newPage();
    p.on('pageerror', e => { console.log('PAGE ERROR', e.message); bad++; });
    await p.goto(BASE + '/ops/programs/library/' + id, { waitUntil: 'networkidle' });
    if (w > 400) {
      ok(await p.getByRole('button', { name: 'Publish to the website, the member Library and Circle' }).count() === 1, 'the button names all three places');
      await p.getByLabel('Where it shows').selectOption('hide');
      ok(await p.getByRole('button', { name: 'Publish to the website and Circle' }).count() === 1, '“On the website only” takes the member Library out of the label');
      await p.getByLabel('Where it shows').selectOption('');
      await p.getByRole('button', { name: 'Publish to the website, the member Library and Circle' }).click();
      await p.getByRole('button', { name: 'Update the website, the member Library and Circle' }).waitFor({ timeout: 20000 });
      const said = [...await p.locator('[role=status]').allInnerTexts(), ...await p.locator('[role=alert]').allInnerTexts()];
      ok(said.some(t => /Published on the website and the member Library/.test(t)), 'it says the website and the member Library were published');
      ok(said.some(t => /Circle wasn’t changed|Circle:/.test(t)), 'the Circle step reports on its own (writes are off on the mock)');
      ok(said.some(t => /Live on the website and the member Library/.test(t)), 'the live banner names where it is live');
      await p.screenshot({ path: OUT + '/library-publish.png', fullPage: false });
    } else {
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll at 390px');
      await p.screenshot({ path: OUT + '/library-publish-phone.png', fullPage: false });
    }
    await c.close();
  }
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
