// The task menu's Delete (app/ops/TaskList.js): one task, then "All like it" for a repeating series and for same-named tasks, at
// desktop and phone width (after `TASKS_DB=1 bash run.sh` and the tasks this file's header in README.md lists). Test database only.
// node scripts/ops-test/task-delete.cjs
const { chromium } = require('playwright');
const cookie = require('fs').readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (name, cond, extra = '') => { if (!cond) bad++; console.log(`${cond ? 'ok ' : 'BAD'} ${name} ${extra}`); };
  const c = await b.newContext({ viewport: { width: 1048, height: 900 } });
  await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const count = async name => (await p.locator('.ops-tasks li .n', { hasText: name }).count());
  const menu = async name => { await p.locator('.ops-tasks li', { hasText: name }).first().getByRole('button', { name: 'Task actions' }).click(); };
  await p.goto('http://localhost:3100/ops/tasks?view=all');
  ok('5 in the series to start', await count('Send the week readings') === 5);
  // One task
  await menu('Book the caterer');
  await p.getByRole('button', { name: 'This task' }).click();
  await p.getByRole('button', { name: 'Yes, delete it' }).click();
  await p.waitForTimeout(3500); await p.reload();
  ok('one task deleted', await count('Book the caterer') === 0);
  // The series
  await menu('Send the week readings');
  await p.getByRole('button', { name: 'All like it…' }).click();
  const hint = await p.locator('.ops-act .hint', { hasText: 'repeating series' }).textContent();
  ok('says 5 in the series', /5 open tasks in this repeating series/.test(hint), hint);
  await p.screenshot({ path: `${__dirname}/out/task-delete.png` });
  await p.getByRole('button', { name: 'Yes, delete all 5' }).click();
  await p.waitForTimeout(3500); await p.reload();
  ok('whole series gone', await count('Send the week readings') === 0);
  // Same-named tasks, at phone width
  await p.setViewportSize({ width: 390, height: 844 }); await p.reload();
  await menu('Check the room');
  await p.getByRole('button', { name: 'All like it…' }).click();
  ok('says 2 called “Check the room”', (await p.locator('.ops-act .hint', { hasText: 'Check the room' }).textContent()).includes('2 open tasks called “Check the room”'));
  ok('phone: no overflow', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  await p.getByRole('button', { name: 'Yes, delete all 2' }).click();
  await p.waitForTimeout(3500); await p.reload();
  ok('both gone', await count('Check the room') === 0);
  // Put a loose task under a whole program from its menu
  await p.setViewportSize({ width: 1048, height: 900 }); await p.goto('http://localhost:3100/ops/tasks?view=all&kind=none');
  await menu('Tidy the inbox');
  const sel = p.getByLabel('Program or session');
  const v = await sel.locator('option', { hasText: /Kālī.*whole program/ }).first().getAttribute('value');
  await sel.selectOption(v);
  await p.locator('.ops-act').getByRole('button', { name: 'Move', exact: true }).click();
  await p.waitForTimeout(2500);
  await p.goto(`http://localhost:3100/ops/tasks?event=${encodeURIComponent(v)}`);
  ok('loose task now under the program', await count('Tidy the inbox') === 1);
  ok('no page errors', !errs.length, errs.join(';'));
  await c.close(); await b.close(); process.exit(bad ? 1 : 0);
})();
