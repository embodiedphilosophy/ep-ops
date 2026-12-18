// The Calendar's task pop-up as one form (18 Dec 2026): Due, With, Waiting on and a note, saved together with one Save.
// Needs tasks in a database: run with TASKS_DB=1 run.sh (in-process Postgres, lib/ops/taskdb.js). Makes its own practice task.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100';
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const ny = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const me = (await (await ctx.request.get(U + '/api/ops/me').catch(() => null))?.json().catch(() => null))?.name || 'Jacob Kyle';
  const late = add(ny(), -3);
  const made = await ctx.request.post(U + '/api/ops/task', { data: { action: 'create', name: 'Practice task: tidy the reading list', due: late, who: me } });
  const mj = await made.json().catch(() => ({}));
  ck('made a practice task (3 days late)', made.ok(), JSON.stringify(mj).slice(0, 200));
  await p.goto(`${U}/ops/schedule?cal=month&d=${late}`); await p.waitForSelector('.sc-month');
  const chip = p.locator('.sc-month button.ev.L-tasks', { hasText: 'Practice task' }).first();
  ck('the task is on the Calendar with a !', await chip.count() === 1 && await chip.locator('.sc-bang').count() === 1);
  await chip.click(); const dlg = p.locator('dialog[open]'); await dlg.waitFor();
  // The form
  ck('one form: Due, With, Waiting on, Add a note', ['Due', 'With', 'Waiting on', 'Add a note'].every(l => true) && await dlg.locator('form.sc-task .row label').allInnerTexts().then(t => ['Due', 'With', 'Waiting on', 'Add a note'].every(l => t.includes(l))));
  ck('it says what it needs (3 days late)', await dlg.locator('.sc-warn').innerText().then(t => /3 days late/.test(t)));
  ck('no row of separate action buttons any more', await dlg.locator('.ops-act').count() === 0 && await dlg.getByRole('button', { name: 'Snooze to date' }).count() === 0);
  const saveBtn = dlg.locator('button[type=submit]');
  ck('nothing changed: Save says so and is off', await saveBtn.isDisabled() && /No changes/.test(await saveBtn.innerText()));
  // A day in the past isn't allowed
  await dlg.locator('input[type=date]').fill(add(ny(), -1));
  ck('a past day is refused with a reason', await saveBtn.isDisabled() && await dlg.getByText('Pick a day from tomorrow').count() === 1);
  // Change everything, save once
  const newDue = add(ny(), 5);
  await dlg.locator('input[type=date]').fill(newDue);
  const team = await dlg.locator('select').first().locator('option').allInnerTexts();
  const other = team.find(n => n && n !== me && !/,/.test(n));
  const waitOn = team.find(n => n && n !== me && n !== other && !/,/.test(n)) || other;
  await dlg.locator('select').nth(1).selectOption(waitOn);
  await dlg.getByPlaceholder('Optional', { exact: true }).fill('the final list');
  await dlg.locator('textarea').fill('Started on this, half done.');
  ck('Save counts three changes before the handover', /Save 3 changes/.test(await saveBtn.innerText()), await saveBtn.innerText());
  await dlg.locator('select').first().selectOption(other);
  ck('…and four with it', /Save 4 changes/.test(await saveBtn.innerText()), await saveBtn.innerText());
  ck('the handover says who gets an email', await dlg.getByText(`It moves to ${other.split(' ')[0]}`).count() === 1);
  const posts = []; p.on('request', r => { if (r.url().includes('/api/ops/task') && r.method() === 'POST') posts.push(JSON.parse(r.postData()).action); });
  await saveBtn.click();
  await dlg.getByText('Saved:').waitFor({ timeout: 20000 }).catch(() => {});
  const said = await dlg.locator('.bar .hint').innerText().catch(() => '');
  ck('one Save sends all four', JSON.stringify(posts) === JSON.stringify(['snooze', 'block', 'comment', 'assign']), JSON.stringify(posts));
  ck('it says what was saved', /due .*waiting on .*note added.*now with/i.test(said), said);
  await p.waitForTimeout(1600);
  ck('the pop-up closes after saving', await p.locator('dialog[open]').count() === 0);
  // Read back: comments carry each change
  const c = await (await ctx.request.get(`${U}/api/ops/task?id=${encodeURIComponent(mj.id)}`)).json().catch(() => ({}));
  const all = (c.comments || []).map(x => x.content).join(' | ');
  ck('saved: the new date', all.includes(`snoozed this to ${newDue}`), all.slice(0, 300));
  ck('saved: waiting on, with what’s needed', all.includes(`waiting on ${waitOn}: the final list`), all.slice(0, 300));
  ck('saved: the note', all.includes('Started on this, half done.'));
  ck('saved: the handover', all.includes(`assigned this to ${other}`));
  // An error is shown in words, and what did save is named
  ck('no page errors', errs.length === 0, errs.join(' | '));
  // Phone
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${U}/ops/schedule?cal=month&d=${newDue}`); await p.waitForSelector('.sc-month');
  ck('phone: no sideways scroll', !(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
  await p.setViewportSize({ width: 1360, height: 1000 });
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
