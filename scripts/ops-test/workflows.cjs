// Program Design → Workflows (app/ops/programs/WorkflowsEditor.js) end to end on the mock: the kinds of program and their steps,
// change a step's timing, add a step, a refused duplicate name, remove a step (asks first; saying no writes nothing), the link
// from Program Design, someone who can't edit events is sent back, phone width. Writes go to the mock only: to the Workflows
// tab, and NEVER to Task Templates (a formula over it on the real sheet; writing there blanked every step on 17 Dec 2026).
// Fresh run.sh, then `source scripts/ops-test/env.sh` (for the second cookie).
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', LOG = path.join(__dirname, 'out/mock.log');
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const logNow = () => fs.readFileSync(LOG, 'utf8');
let seen = ''; const reset = () => { seen += logNow(); fs.writeFileSync(LOG, ''); }; // everything the mock logged this run, across resets
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const WF = U + '/ops/tasks?view=workflows';
(async () => {
  const b = await chromium.launch();
  const open = async (c, vp = { width: 1440, height: 1000 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const p = await open(cookie);

  await p.goto(U + '/ops/programs?show=workflows&track=WSML', { waitUntil: 'networkidle' });
  ck('the old Program Design address lands on Tasks & Workflows', /\/ops\/tasks\?.*view=workflows/.test(p.url()), p.url());

  await p.goto(WF + '&track=WSML', { waitUntil: 'networkidle' });
  const kinds = p.locator('.wf-kinds button');
  ck('the kinds of program are listed', await kinds.count() >= 3, await kinds.count());
  ck('Every program comes first', /Every program/.test(await kinds.first().innerText()));
  ck('?track=WSML opens the monthly lecture', /Wisdom School monthly lecture/.test(await p.locator('.wf-head h2').innerText()));
  const steps = p.locator('.wf-step');
  const n0 = await steps.count();
  ck('its steps are shown', n0 > 0, n0);
  const whens = await p.locator('.wf-step .when').allInnerTexts();
  const days = whens.map(w => /On the day/.test(w) ? 0 : (/before/.test(w) ? -1 : 1) * Number((w.match(/\d+/) || [0])[0]));
  ck('steps run in date order', days.every((d, i) => i === 0 || d >= days[i - 1]), whens);
  ck('each step that is on says how it ticks itself off', (await p.locator('.wf-step:not(.off) .d').allInnerTexts()).every(t => /^Ticks off: /.test(t)));

  // Change the first step's timing
  const first = p.locator('.wf-step:not(.off)').first(), firstName = await first.locator('.t').innerText();
  await first.click();
  const form = p.locator('form.wf-form');
  await form.waitFor();
  ck('a step opens in place to edit, with what it counts from and its phase', await form.locator('label', { hasText: 'Counted from' }).count() === 1 && await form.locator('label', { hasText: 'Phase' }).count() === 1 && /Ticks itself off when/.test(await form.innerText()));
  reset();
  await form.locator('input[aria-label="Days"]').fill('30');
  await form.locator('select[aria-label="Before or after the session"]').selectOption('before');
  let told = '';
  p.on('dialog', d => { if (d.type() === 'alert') told = d.message(); d.accept(); });
  await form.getByRole('button', { name: 'Save step' }).click();
  await p.waitForFunction(() => !document.querySelector('form.wf-form'), null, { timeout: 15000 });
  ck('the new timing was written to the Workflows tab', /'Workflows'!H\d+/.test(logNow()) && /-30/.test(logNow()), logNow());
  ck('the change is in the Change Log', /Change Log/.test(logNow()));
  ck('staff are told when tasks follow', /next morning/.test(told), told);

  // Add a step
  await p.goto(WF + '&track=WSML', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: '+ Add a step' }).click();
  const nf = p.locator('form.wf-form');
  await nf.locator('input').first().fill('Check the Zoom link');
  await nf.locator('input[list="wf-who"]').fill('Course Host');
  await nf.locator('input[aria-label="Days"]').fill('3');
  reset();
  await nf.getByRole('button', { name: 'Add step' }).click();
  await p.waitForFunction(() => !document.querySelector('form.wf-form'), null, { timeout: 15000 });
  ck('the new step was written to the Workflows tab', /'Workflows'!F\d+/.test(logNow()) && /Check the Zoom link/.test(logNow()), logNow());
  await p.waitForTimeout(1500);
  await p.goto(WF + '&track=WSML', { waitUntil: 'networkidle' });
  let shown = false;
  for (let i = 0; i < 8 && !shown; i++) { shown = await p.locator('.wf-step', { hasText: 'Check the Zoom link' }).count() === 1; if (!shown) { await p.waitForTimeout(5000); await p.reload({ waitUntil: 'networkidle' }); } }
  ck('the new step shows in the list', shown);

  // The same name again is refused
  await p.getByRole('button', { name: '+ Add a step' }).click();
  const df = p.locator('form.wf-form');
  await df.locator('input').first().fill('check the zoom LINK');
  await df.locator('input[list="wf-who"]').fill('Marketing');
  reset();
  await df.getByRole('button', { name: 'Add step' }).click();
  await df.locator('.row.bad').waitFor({ timeout: 10000 });
  ck('a second step with the same name is refused with a reason', /already has a step with that name/.test(await df.locator('.row.bad .hint').innerText()));
  ck('nothing was written for the refused step', !/WROTE|APPENDED/.test(logNow()), logNow());
  await df.getByRole('button', { name: 'Close' }).click();

  // Remove: no writes nothing, yes clears the row
  await p.locator('.wf-step', { hasText: 'Check the Zoom link' }).click();
  const rf = p.locator('form.wf-form');
  reset();
  p.removeAllListeners('dialog');
  p.once('dialog', d => d.dismiss());
  await rf.getByRole('button', { name: 'Remove step' }).click(); await p.waitForTimeout(800);
  ck('saying no to Remove writes nothing', !/WROTE/.test(logNow()), logNow());
  p.on('dialog', d => d.accept());
  await rf.getByRole('button', { name: 'Remove step' }).click();
  await p.waitForFunction(() => !document.querySelector('form.wf-form'), null, { timeout: 15000 });
  ck('Remove clears the step’s row and logs it', /'Workflows'!F\d+/.test(logNow()) && /step removed/.test(logNow()), logNow());

  // A suggested step, one click
  await p.goto(WF + '&track=WSML', { waitUntil: 'networkidle' });
  const sug = p.locator('.wf-suggest li', { hasText: 'Invite a teacher' });
  ck('suggested steps are offered', await sug.count() === 1);
  reset();
  await sug.getByRole('button', { name: 'Add' }).click();
  await p.waitForTimeout(2500);
  ck('Add writes the suggested step to the Workflows tab', /'Workflows'!F\d+/.test(logNow()) && /Invite a teacher/.test(logNow()), logNow());
  await p.reload({ waitUntil: 'networkidle' });
  ck('once added, it is a step and no longer a suggestion', await p.locator('.wf-step', { hasText: 'Invite a teacher' }).count() === 1 && await p.locator('.wf-suggest li', { hasText: 'Invite a teacher' }).count() === 0);

  // A step that's off (a suggestion on the sheet) shows, dimmed, and can be switched on
  await p.goto(WF + '&track=WSML', { waitUntil: 'networkidle' });
  const off = p.locator('.wf-step.off', { hasText: 'Invite lecturer and confirm date' });
  ck('steps that are off show, dimmed, marked as suggested', await off.count() === 1 && /Off · a suggested step/.test(await off.innerText()));
  await off.click();
  const of = p.locator('form.wf-form'); await of.waitFor();
  ck('its On box is unticked', !(await of.locator('.wf-on input').isChecked()));
  reset();
  await of.locator('.wf-on input').check();
  await of.getByRole('button', { name: 'Save step' }).click();
  await p.waitForFunction(() => !document.querySelector('form.wf-form'), null, { timeout: 15000 });
  ck('switching it on ticks its Active box on the Workflows tab', /'Workflows'!A\d+/.test(logNow()) && /TRUE/.test(logNow()), logNow());
  ck('nothing in this whole run wrote to Task Templates', !/WROTE[^\n]*Task Templates|APPENDED[^\n]*'Task Templates'/.test(seen + logNow()));

  // Someone who can't edit events is sent back to Program Design
  const q = await open(as('ichha@example.com'));
  await q.goto(WF, { waitUntil: 'networkidle' });
  ck('someone who can’t edit events doesn’t get the editor', await q.locator('.wf-kinds').count() === 0);
  const api = await q.request.post(U + '/api/ops/workflows', { data: { action: 'add', step: { track: 'WSML', task: 'x', assign_to: 'Teacher', offset_days: '1' } } });
  ck('and the API refuses them', api.status() === 403, api.status());

  // Phone width
  const m = await open(cookie, { width: 390, height: 844 });
  await m.goto(WF + '&track=WSML', { waitUntil: 'networkidle' });
  const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ck('phone: no sideways scrolling', over <= 1, over);
  ck('no page errors', !p.errs.length && !m.errs.length, [...p.errs, ...m.errs]);
  await b.close();
  console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
})();
