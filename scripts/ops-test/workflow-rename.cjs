// Tasks & Workflows › Workflows: rename a kind of program and a launch run-up, then put the kind back, desktop and phone (after run.sh).
// Writes go to the mock only (out/mock.log). node scripts/ops-test/workflow-rename.cjs
const { chromium } = require('playwright');
const cookie = require('fs').readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (name, cond, extra = '') => { if (!cond) bad++; console.log(`${cond ? 'ok ' : 'BAD'} ${name} ${extra}`); };
  for (const [label, vp] of [['desktop', { width: 1048, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    const c = await b.newContext({ viewport: vp });
    await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:3100/ops/tasks?view=workflows&track=MM');
    const head = p.locator('.wf-steps .wf-head').first();
    const newName = label === 'desktop' ? 'Monday Meditations' : 'Meditation Mondays (weekly)';
    await head.getByRole('button', { name: 'Rename' }).click();
    await head.getByLabel('Name').fill(newName);
    await head.getByRole('button', { name: 'Save' }).click();
    await p.waitForTimeout(2500);
    await p.reload();
    ok(`${label}: kind renamed in the heading`, (await p.locator('.wf-steps h2').first().textContent()) === newName);
    ok(`${label}: and in the list`, (await p.locator('.wf-kinds').textContent()).includes(newName));
    await p.screenshot({ path: `${__dirname}/out/wf-rename-${label}.png` });
    // Back to the usual name
    await p.locator('.wf-steps .wf-head').first().getByRole('button', { name: 'Rename' }).click();
    await p.getByRole('button', { name: /Back to “Meditation Mondays”/ }).click();
    await p.waitForTimeout(2500); await p.reload();
    ok(`${label}: back to its usual name`, (await p.locator('.wf-steps h2').first().textContent()) === 'Meditation Mondays');
    // A launch run-up
    // The Course run-up, inside “Course or special event” (Before launch)
    await p.locator('.wf-kinds button', { hasText: 'Course or special event' }).first().click();
    const h = p.locator('.wf-pb-title');
    await h.getByRole('button', { name: 'Rename' }).click();
    await h.getByLabel('Name').fill(`Course launch ${label}`);
    await h.getByRole('button', { name: 'Save' }).click();
    await p.waitForTimeout(2500); await p.reload();
    await p.locator('.wf-kinds button', { hasText: 'Course or special event' }).first().click();
    ok(`${label}: run-up renamed`, (await p.locator('.wf-pb-title h2').textContent()) === `Course launch ${label}`);
    // An empty name is refused for a run-up
    const h2 = p.locator('.wf-pb-title');
    await h2.getByRole('button', { name: 'Rename' }).click();
    await h2.getByLabel('Name').fill('');
    await h2.getByRole('button', { name: 'Save' }).click();
    ok(`${label}: empty run-up name refused`, (await h2.locator('[role=alert]').textContent().catch(() => '')) === 'Give it a name');
    ok(`${label}: no overflow, no errors`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) && !errs.length, errs.join(';'));
    await c.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
