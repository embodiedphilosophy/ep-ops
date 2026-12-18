// Where a task came from, and "Make this a workflow step", in the browser (after `TASKS_DB=1 bash run.sh` and a task “Send the week's
// practice sheet” for Floss under The Many Faces of Kālī wk 1, due a few days before). Writes go to the mock and the test database only.
// node scripts/ops-test/task-origin.cjs
const { chromium } = require('playwright');
const cookie = require('fs').readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (name, cond, extra = '') => { if (!cond) bad++; console.log(`${cond ? 'ok ' : 'BAD'} ${name} ${extra}`); };
  const c = await b.newContext({ viewport: { width: 1048, height: 900 } });
  await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/ops/tasks?view=all');
  const row = p.locator('.ops-tasks li', { hasText: 'practice sheet' }).first();
  ok('says who added it', (await row.locator('.meta').textContent()).includes('added by Jacob'));
  await row.getByRole('button', { name: 'Task actions' }).click();
  await p.getByRole('button', { name: 'Make this a workflow step…' }).click();
  const hint = await p.locator('.ops-act .hint', { hasText: 'Every program of this kind' }).textContent();
  ok('says what will happen', /\d+ days? before each session/.test(hint), hint);
  await p.screenshot({ path: `${__dirname}/out/task-origin.png` });
  await p.getByRole('button', { name: 'Add to the workflow' }).click();
  await p.locator('.ops-act .hint', { hasText: 'Added to the' }).waitFor({ timeout: 15000 });
  ok('row now says which workflow', (await row.locator('.meta').textContent()).includes('workflow'));
  await p.goto('http://localhost:3100/ops/tasks?view=workflows&track=SS');
  ok('the step is on the Sādhana School workflow', (await p.locator('.wf-steps').textContent()).includes('practice sheet'));
  ok('no page errors', !errs.length, errs.join(';'));
  await c.close(); await b.close(); process.exit(bad ? 1 : 0);
})();
