// "+ Task" with a teacher of an event, weekly until an end date, desktop and phone (after `TASKS_DB=1 bash run.sh`).
// Only the pop-up is driven; the Add task POST is blocked, so nothing is saved. node scripts/ops-test/task-series.cjs
const { chromium } = require('playwright');
const cookie = require('fs').readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  for (const [label, vp] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    const c = await b.newContext({ viewport: vp });
    await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
    const p = await c.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.route('**/api/ops/task', r => r.request().method() === 'POST' ? r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"made":5}' }) : r.continue());
    await p.goto('http://localhost:3100/ops/tasks?view=all');
    await p.getByRole('button', { name: '+ Task' }).first().click();
    const d = p.getByRole('dialog', { name: 'New task' });
    await d.getByLabel('Task', { exact: true }).fill('Send the week’s readings');
    const ev = await d.getByLabel('Event').locator('option', { hasText: 'CHITHEADS' }).first().getAttribute('value');
    await d.getByLabel('Event').selectOption(ev);
    const teachers = await d.locator('optgroup[label="Teaching this event"] option').allTextContents();
    await d.getByLabel('Owner').selectOption('Mary Reilly Nichols');
    await d.locator('input[type=date]').first().fill('2026-12-23');
    await d.getByLabel('Repeat').selectOption('weekly');
    await d.getByLabel('Until').fill('2027-01-20');
    const msg = await d.locator('.pg-zoom-msg').allTextContents();
    await p.screenshot({ path: `${__dirname}/out/task-series-${label}.png`, fullPage: false });
    await d.getByRole('button', { name: 'Add task' }).click();
    const done = await d.locator('[role=status]').textContent().catch(() => '');
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const ok = teachers.includes('Mary Reilly Nichols') && msg.some(m => /^5 tasks, added now/.test(m)) && msg.some(m => /Mary is teaching this event/.test(m)) && /5 tasks added.*Mary will get an email reminder/.test(done) && !overflow && !errors.length;
    if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'BAD'} ${label}`, JSON.stringify({ teachers, msg, done, overflow, errors }));
    await c.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
