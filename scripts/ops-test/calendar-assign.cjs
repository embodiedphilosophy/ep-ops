// Who's on it (18 Dec 2026): any Master Schedule item is given to someone from its pop-up (CalendarInfo.js Assign).
// Needs tasks in a database: run with TASKS_DB=1 run.sh (in-process Postgres). Gives a Scaffolding Friday to someone,
// checks the item says so, the task exists once (not drawn twice), hands it on, refuses a second task for the same item,
// then takes it back off. Desktop and phone.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100';
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const ny = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const nextFri = () => { let d = add(ny(), 1); while (new Date(d + 'T12:00:00Z').getUTCDay() !== 5) d = add(d, 1); return d; };
(async () => {
  const b = await chromium.launch();
  for (const [label, vp] of [['desktop', { width: 1360, height: 1000 }], ['phone', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport: vp });
    await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const fri = label === 'desktop' ? nextFri() : add(nextFri(), 7);
    await p.goto(`${U}/ops/schedule?cal=day&d=${fri}`); await p.waitForSelector('.sc-grid');
    const chip = () => p.locator('button.ev.L-scaffolding', { hasText: 'Scaffolding due' }).first();
    ck(`${label}: the Scaffolding Friday is there`, await chip().count() === 1);
    await chip().click(); let dlg = p.locator('dialog[open]'); await dlg.waitFor();
    const sel = dlg.locator('.sc-assign select');
    ck(`${label}: the pop-up has Who's on it, Nobody yet`, await sel.count() === 1 && (await sel.inputValue()) === '');
    const team = (await sel.locator('option').allInnerTexts()).filter(Boolean).filter(n => n !== 'Nobody yet');
    const [a, bb] = team;
    await sel.selectOption(a);
    ck(`${label}: it says what will happen`, /gets a task/.test(await dlg.locator('.sc-assign .hint').innerText()));
    await dlg.locator('.sc-assign').getByRole('button', { name: /Give to/ }).click();
    await dlg.locator('.sc-assign .hint', { hasText: 'Given to' }).waitFor();
    ck(`${label}: saved`, true);
    // Back on the calendar: the item says who; the task isn't drawn a second time (a page may keep its task list for 3 s)
    await p.waitForTimeout(3500);
    await p.goto(`${U}/ops/schedule?cal=day&d=${fri}`); await p.waitForSelector('.sc-grid');
    ck(`${label}: the item carries ${a.split(' ')[0]}’s initials`, (await chip().locator('.sc-who').getAttribute('aria-label')) === `With ${a}`);
    ck(`${label}: not shown twice on My tasks`, await p.locator('button.ev.L-tasks', { hasText: 'Scaffolding due' }).count() === 0);
    // A second task for the same item is refused
    const again = await ctx.request.post(`${U}/api/ops/task`, { data: { action: 'create', name: 'x', due: fri, who: a, cal: `nl-due-${add(fri, 2)}` } });
    ck(`${label}: a second task for the same item is refused`, again.status() === 409);
    // Hand it on, then take it off
    await chip().click(); dlg = p.locator('dialog[open]'); await dlg.waitFor();
    ck(`${label}: the pop-up shows who has it`, (await dlg.locator('.sc-assign select').inputValue()) === a);
    if (bb) {
      await dlg.locator('.sc-assign select').selectOption(bb);
      await dlg.locator('.sc-assign').getByRole('button', { name: /Give to/ }).click();
      await dlg.locator('.sc-assign .hint', { hasText: 'Given to' }).waitFor();
      ck(`${label}: handed on to ${bb.split(' ')[0]}`, true);
    }
    await dlg.locator('.sc-assign select').selectOption('');
    await dlg.locator('.sc-assign').getByRole('button', { name: 'Remove' }).click();
    await dlg.locator('.sc-assign .hint', { hasText: 'Taken off' }).waitFor();
    ck(`${label}: taken back off`, true);
    if (label === 'phone') ck('phone: nothing wider than the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    ck(`${label}: no page errors`, !errs.length, errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
})();
