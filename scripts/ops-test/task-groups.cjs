// Tasks & Workflows › All tasks, kinds and programs, in the browser (after `TASKS_DB=1 bash run.sh`): add a kind, bring a program into it,
// a task for the whole program and one for a session, both counted under the new kind; the event picker grouped; phone width.
// Writes go to the mock and the test task database only. node scripts/ops-test/task-groups.cjs
const { chromium } = require('playwright');
const cookie = require('fs').readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const B = 'http://localhost:3100';
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (name, cond, extra = '') => { if (!cond) bad++; console.log(`${cond ? 'ok ' : 'BAD'} ${name} ${extra}`); };
  const c = await b.newContext({ viewport: { width: 1048, height: 900 } });
  await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${B}/ops/tasks?view=all`);
  // A new kind
  await p.getByRole('button', { name: '+ New kind' }).click();
  await p.getByLabel('Name of the new kind').fill('Seasonal Sādhana');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.waitForURL(/kind=K-/, { timeout: 15000 });
  await p.waitForTimeout(1500); await p.reload();
  ok('new kind on the left, picked', (await p.locator('.wf-kinds a[aria-current]').textContent()).includes('Seasonal Sādhana'));
  ok('its programs panel is open and empty', await p.locator('.tg-programs[open]').count() === 1 && (await p.locator('.tg-list li').count()) === 0);
  // Bring The Many Faces of Kālī in
  const bring = p.getByLabel('Bring a program into Seasonal Sādhana');
  const opt = await bring.locator('option', { hasText: 'Many Faces' }).first().getAttribute('value');
  await bring.selectOption(opt);
  await p.getByRole('button', { name: 'Move here' }).click();
  await p.waitForTimeout(2500); await p.reload();
  ok('program now listed in the kind', (await p.locator('.tg-list').textContent()).includes('The Many Faces of Kālī'));
  await p.screenshot({ path: `${__dirname}/out/task-groups-kind.png` });
  // A task for the whole program, then one for its first session
  for (const [name, pick] of [['Plan the season', /Kālī.*whole program/], ['Send readings', /Kālī wk 1/]]) {
    await p.getByRole('button', { name: '+ Task' }).first().click();
    const d = p.getByRole('dialog', { name: 'New task' });
    await d.getByLabel('Task', { exact: true }).fill(name);
    const v = await d.getByLabel('Event').locator('option', { hasText: pick }).first().getAttribute('value');
    await d.getByLabel('Event').selectOption(v);
    if (String(pick).includes('whole')) ok('whole program says so', await d.getByText('A task for the program as a whole').count() === 1);
    await d.getByRole('button', { name: 'Add task' }).click();
    await d.locator('[role=status]').waitFor({ timeout: 15000 });
    await p.waitForTimeout(1600);
  }
  await p.reload();
  const listed = await p.locator('.wf-steps').textContent();
  ok('both tasks under the new kind', listed.includes('Plan the season') && listed.includes('Send readings'));
  ok('the kind counts its tasks', /Seasonal Sādhana\s*[23]/.test(await p.locator('.wf-kinds').textContent()));
  // Filter by the whole program: both show
  const prog = await p.locator('select[name=event] option', { hasText: 'whole program' }).filter({ hasText: 'Kālī' }).first().getAttribute('value');
  await p.goto(`${B}/ops/tasks?event=${encodeURIComponent(prog)}`);
  const f = await p.locator('.wf-steps').textContent();
  ok('program filter shows the program’s and its sessions’ tasks', f.includes('Plan the season') && f.includes('Send readings'));
  ok('picker grouped by kind', await p.locator('select[name=event] optgroup[label="Seasonal Sādhana"]').count() === 1);
  ok('no page errors', !errs.length, errs.join(';'));
  // Delete the kind: the program goes back to its own kind, the tasks stay
  await p.goto(`${B}/ops/tasks?view=all`);
  await p.locator('.wf-kinds a', { hasText: 'Seasonal Sādhana' }).click();
  await p.locator('.tg-programs summary').click();
  await p.getByRole('button', { name: 'Delete this kind' }).click();
  await p.getByRole('button', { name: 'Yes, delete it' }).click();
  await p.waitForURL(u => !/kind=K-/.test(String(u)), { timeout: 15000 });
  ok('kind gone from the list', !(await p.locator('.wf-kinds').textContent()).includes('Seasonal Sādhana'));
  ok('its tasks are still there', (await p.locator('.wf-steps').textContent()).includes('Plan the season'));
  // Put it back, at phone width
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${B}/ops/tasks?view=all&kind=SS`);
  ok('phone: no overflow', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  await p.screenshot({ path: `${__dirname}/out/task-groups-phone.png`, fullPage: false });
  await c.close(); await b.close(); process.exit(bad ? 1 : 0);
})();
