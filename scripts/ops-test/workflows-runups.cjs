// Program Design → Workflows, launch run-ups (the Playbooks tab) end to end on the mock: the run-ups listed under the session kinds,
// a kind links to its usual run-up, steps grouped by the key date they count from, change a step's timing, add a step, a refused
// bad step, remove one (no writes nothing), phone width. The mock has no Playbooks tab until the launch wizard's page makes it,
// so this opens Campaigns › Launches first. Writes go to the mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', LOG = path.join(__dirname, 'out/mock.log');
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const logNow = () => fs.readFileSync(LOG, 'utf8');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const WF = U + '/ops/programs?show=workflows';
(async () => {
  const b = await chromium.launch();
  const open = async (vp = { width: 1440, height: 1000 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const p = await open();
  await p.goto(U + '/ops/campaigns?view=launches', { waitUntil: 'networkidle' }); // makes the Playbooks tab with the seven starting run-ups
  let listed = false;
  for (let i = 0; i < 10 && !listed; i++) { await p.goto(WF + '&track=EVENT', { waitUntil: 'networkidle' }); listed = await p.locator('.wf-group', { hasText: 'Launch run-ups' }).count() === 1; if (!listed) await p.waitForTimeout(8000); }
  ck('the launch run-ups are listed under the session kinds', listed);
  ck('the session kinds come first', /around each session/i.test(await p.locator('.wf-group').first().innerText()));
  ck('a non-empty kind opens by default', !/Every program/.test(await (await (await p.goto(WF, { waitUntil: 'networkidle' }), p.locator('.wf-head h2'))).innerText()));
  await p.goto(WF + '&track=EVENT', { waitUntil: 'networkidle' });
  const link = p.locator('.wf-usual .linkish');
  ck('a course links to its usual run-up', /Course run-up/.test(await link.innerText()));
  await link.click();
  await p.locator('.wf-head h2', { hasText: 'Course' }).waitFor();
  ck('the address follows the run-up', /playbook=PB-course/.test(p.url()), p.url());
  ck('steps are grouped by the date they count from', /counted from first session/i.test(await p.locator('.wf-phase h3').first().innerText()));
  const whens = await p.locator('.wf-step .when').allInnerTexts();
  ck('each step says when, in words', whens.length >= 5 && whens.every(w => /before|after|^On /.test(w)), whens);

  // Change one step's timing
  const step = p.locator('.wf-step', { hasText: 'Promo #1' }).first();
  await step.click();
  const f = p.locator('form.wf-form'); await f.waitFor();
  ck('a step opens in place with its kind and its date', await f.locator('select[aria-label="The date it counts from"]').count() === 1 && await f.locator('label', { hasText: 'Sends at (Eastern)' }).count() === 1);
  fs.writeFileSync(LOG, '');
  await f.locator('input[aria-label="Days"]').fill('24');
  let told = ''; p.on('dialog', d => { if (d.type() === 'alert') told = d.message(); d.accept(); });
  await f.getByRole('button', { name: 'Save step' }).click();
  await p.waitForFunction(() => !document.querySelector('form.wf-form'), null, { timeout: 15000 });
  ck('the new timing was written to the playbook', /WROTE 'Playbooks'/.test(logNow()), logNow().slice(0, 300));
  await p.goto(WF + '&playbook=PB-course', { waitUntil: 'networkidle' });
  ck('and Promo #1 now reads 24 days before the first session', /24 days before first session/.test(await p.locator('.wf-step', { hasText: 'Promo #1' }).first().locator('.when').innerText()));
  ck('staff are told launches already set up keep their steps', /already set up keep/.test(told), told);

  // Add a step; a bad one is refused
  await p.goto(WF + '&playbook=PB-course', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: '+ Add a step' }).click();
  const nf = p.locator('form.wf-form');
  await nf.locator('input').first().fill('Teacher video for the ads');
  await nf.locator('select').first().selectOption('task');
  await nf.locator('input[aria-label="Days"]').fill('soon');
  fs.writeFileSync(LOG, '');
  await nf.getByRole('button', { name: 'Add step' }).click();
  await nf.locator('.row.bad').waitFor({ timeout: 10000 });
  ck('a bad number of days is refused, nothing written', /whole number/.test(await nf.locator('.row.bad .hint').innerText()) && !/WROTE/.test(logNow()));
  await nf.locator('input[aria-label="Days"]').fill('30');
  await nf.getByRole('button', { name: 'Add step' }).click();
  await p.waitForFunction(() => !document.querySelector('form.wf-form'), null, { timeout: 15000 });
  ck('the new step was written to the playbook (the mock log cuts long cells, so the list below checks it)', /WROTE 'Playbooks'/.test(logNow()), logNow().slice(0, 400));
  await p.goto(WF + '&playbook=PB-course', { waitUntil: 'networkidle' });
  ck('it shows in the run-up', await p.locator('.wf-step', { hasText: 'Teacher video for the ads' }).count() === 1);

  // Remove it: no writes nothing, yes takes it out
  await p.locator('.wf-step', { hasText: 'Teacher video for the ads' }).click();
  const rf = p.locator('form.wf-form');
  fs.writeFileSync(LOG, '');
  p.removeAllListeners('dialog'); p.once('dialog', d => d.dismiss());
  await rf.getByRole('button', { name: 'Remove step' }).click(); await p.waitForTimeout(800);
  ck('saying no writes nothing', !/WROTE/.test(logNow()));
  p.on('dialog', d => d.accept());
  await rf.getByRole('button', { name: 'Remove step' }).click();
  await p.waitForFunction(() => !document.querySelector('form.wf-form'), null, { timeout: 15000 });
  await p.goto(WF + '&playbook=PB-course', { waitUntil: 'networkidle' });
  ck('removed', await p.locator('.wf-step', { hasText: 'Teacher video for the ads' }).count() === 0 && /Playbooks/.test(logNow()));

  const m = await open({ width: 390, height: 844 });
  await m.goto(WF + '&playbook=PB-ss-term', { waitUntil: 'networkidle' });
  ck('phone: no sideways scrolling', await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1);
  ck('no page errors', !p.errs.length && !m.errs.length, [...p.errs, ...m.errs]);
  await b.close();
  console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
})();
