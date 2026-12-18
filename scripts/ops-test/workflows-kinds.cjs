// Tasks & Workflows › Workflows centred on programs (after `bash run.sh`): add a kind, a step for the program as a whole and one for each
// session, rename it, hide and show a track, delete the added kind; desktop and phone. Writes go to the mock only.
// node scripts/ops-test/workflows-kinds.cjs
const { chromium } = require('playwright');
const cookie = require('fs').readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const B = 'http://localhost:3100/ops/tasks?view=workflows';
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (name, cond, extra = '') => { if (!cond) bad++; console.log(`${cond ? 'ok ' : 'BAD'} ${name} ${extra}`); };
  const c = await b.newContext({ viewport: { width: 1048, height: 900 } });
  await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(B);
  ok('the recipe in order', JSON.stringify(await p.locator('.wf-part-head h3').allTextContents()) === JSON.stringify(['1 Before launch', '2 For the program as a whole', '3 For each session', '4 For every program']),
    JSON.stringify(await p.locator('.wf-part-head h3').allTextContents()));
  ok('only kinds on the left', !(await p.locator('.wf-kinds').textContent()).includes('Launch run-ups') && !(await p.locator('.wf-kinds').textContent()).includes('For every program'));
  const rail = await p.evaluate(() => [...document.querySelectorAll('.wf-kinds button')].every(b => b.scrollHeight <= b.clientHeight + 1));
  ok('no squeezed items in the list', rail);
  // A new kind
  await p.getByRole('button', { name: '+ New kind of program' }).click();
  await p.getByLabel('Name of the new kind').fill('Seasonal Sādhana');
  await p.locator('.wf-newkind-form').getByRole('button', { name: 'Add', exact: true }).click();
  await p.waitForURL(/track=K-/, { timeout: 15000 });
  ok('new kind open', (await p.locator('.wf-steps h2').first().textContent()) === 'Seasonal Sādhana');
  // A step for the program as a whole
  const part = name => p.locator('.wf-part', { has: p.getByRole('heading', { name }) });
  await part('For the program as a whole').getByRole('button', { name: '+ Add a step' }).click();
  const f1 = part('For the program as a whole').locator('form, .wf-form').first();
  await f1.getByLabel('Step', { exact: true }).fill('Plan the season');
  await f1.getByLabel('Who does it', { exact: true }).fill('Jacob').catch(async () => { await f1.getByLabel('Who does it', { exact: true }).selectOption({ index: 1 }); });
  await f1.getByRole('button', { name: /Save|Add/ }).first().click();
  await p.waitForTimeout(3000); await p.reload();
  ok('whole-program step saved there', (await part('For the program as a whole').textContent()).includes('Plan the season'));
  // One for each session
  await part('For each session').getByRole('button', { name: '+ Add a step' }).click();
  const f2 = part('For each session').locator('form, .wf-form').first();
  await f2.getByLabel('Step', { exact: true }).fill('Send the week practice');
  await f2.getByLabel('Who does it', { exact: true }).fill('Floss').catch(async () => { await f2.getByLabel('Who does it', { exact: true }).selectOption({ index: 1 }); });
  await f2.getByRole('button', { name: /Save|Add/ }).first().click();
  await p.waitForTimeout(3000); await p.reload();
  ok('per-session step saved there', (await part('For each session').textContent()).includes('Send the week practice'));
  // Its launch run-up: none at first, then the Course run-up with its steps right here
  ok('a new kind starts with no run-up', (await p.getByLabel('Launch run-up').inputValue()) === '');
  await p.getByLabel('Launch run-up').selectOption({ label: 'Course run-up' });
  await p.waitForTimeout(3000); await p.reload();
  ok('run-up chosen and its steps shown', (await p.getByLabel('Launch run-up').inputValue()) === 'PB-course' && await part('Before launch').locator('.wf-step').count() > 0);
  ok('the list counts both', /1 for the program · 1 per session/.test(await p.locator('.wf-kinds button[aria-current]').textContent()));
  // An automated step from the suggestions: shown as automatic, counted apart
  await p.locator('.wf-suggest li', { hasText: 'posted to Circle' }).getByRole('button', { name: 'Add' }).click();
  await p.waitForTimeout(3000); await p.reload();
  ok('automatic step shown as such', (await part('For each session').locator('.wf-step.auto').textContent()).includes('⚙ Automatic'));
  ok('counted as automatic', /1 automatic/.test(await p.locator('.wf-kinds button[aria-current]').textContent()));
  await p.screenshot({ path: `${__dirname}/out/workflows-kind.png` });
  // Hide a track, then show it again
  await p.locator('.wf-kinds button', { hasText: 'Meditation Mondays' }).click();
  await p.getByRole('button', { name: 'Hide this kind' }).click();
  await p.getByRole('button', { name: 'Yes, hide it' }).click();
  await p.waitForTimeout(3000); await p.goto(`${B}&track=MM`);
  ok('hidden track under Hidden kinds', (await p.locator('.wf-more').textContent()).includes('Meditation Mondays'));
  await p.getByRole('button', { name: 'Show it again' }).click();
  await p.waitForTimeout(3000); await p.reload();
  ok('shown again', !(await p.locator('.wf-more').count()) || !(await p.locator('.wf-more').textContent()).includes('Meditation Mondays'));
  // Delete the added kind
  await p.locator('.wf-kinds button', { hasText: 'Seasonal Sādhana' }).click();
  await p.getByRole('button', { name: 'Delete this kind' }).click();
  await p.getByRole('button', { name: 'Yes, delete it' }).click();
  await p.waitForURL(u => !/track=K-/.test(String(u)), { timeout: 15000 });
  ok('kind deleted', !(await p.locator('.wf-kinds').textContent()).includes('Seasonal Sādhana'));
  ok('no page errors', !errs.length, errs.join(';'));
  await p.setViewportSize({ width: 390, height: 844 }); await p.reload();
  ok('phone: no overflow', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  await c.close(); await b.close(); process.exit(bad ? 1 : 0);
})();
