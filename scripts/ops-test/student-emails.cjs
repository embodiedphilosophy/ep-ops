// Student emails set up in Program Design (lib/ops/studentemails.js), in a browser on the mock: a program made with "Add a program" gets
// its welcome email drafted and its reminders tried; what couldn't be set up shows in red on Program Design and on the program page; the
// welcome email can be edited, previewed and turned on. Desktop and phone.
// Fresh run.sh, then restart `next start` with PROGRAM_SETUP_KIT=live (source env.sh first) so the Kit tag and sequence are made in the mock.
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs'), cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim().replace(/^ep_ops=/, '');
const U = 'http://localhost:3100'; let bad = 0; const ck = (n, c) => { if (!c) { bad++; console.log('FAIL', n); } else console.log('ok  ', n); };
const post = (path, body) => fetch(U + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${cookie}` }, body: JSON.stringify(body) }).then(r => r.json());
(async () => {
  const made = await post('/api/ops/program', { action: 'create', name: 'Browser Welcome Course', track: 'EVENT', start: '2027-03-03', count: 2, every: 'weekly', time: '6pm ET' });
  ck('making a program sets up its student emails and says what couldn’t be done', made.ok && /couldn’t be set up/.test(made.message) && /welcome email is drafted/.test(made.message));
  const series = made.series, page = `${U}/ops/programs/${encodeURIComponent(made.key)}?view=checklist`;
  const b = await chromium.launch();
  for (const [name, vp] of [['desktop', { width: 1360, height: 1000 }], ['phone', { width: 390, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(`${U}/ops/programs`);
    await p.waitForSelector('[aria-label="Student emails"] .se-problems', { timeout: 20000 });
    ck(`${name}: Program Design opens with the programs whose student emails couldn’t be set up`, (await p.locator('[aria-label="Student emails"]').innerText()).includes('Browser Welcome Course'));
    ck(`${name}: Program Design has no Replays tab`, !(await p.locator('.ops-tabs a, nav[aria-label*="views"] a', { hasText: /^Replays$/ }).count()));
    await p.locator('[aria-label="Student emails"] a', { hasText: 'Browser Welcome Course' }).first().click();
    await p.waitForSelector('details#student-emails[open] .se-form', { timeout: 20000 });
    ck(`${name}: the link opens the program’s Student emails with the reason in red`, /no Zoom link yet/.test(await p.locator('#student-emails .se-problems').innerText()));
    ck(`${name}: the welcome email is drafted with the program’s own facts`, /Browser Welcome Course/.test(await p.locator('#student-emails textarea').inputValue()));
    if (name === 'desktop') {
      await p.locator('#student-emails input').first().fill('Welcome to Browser Welcome Course!');
      await p.getByRole('button', { name: 'Preview' }).click(); await p.waitForSelector('iframe.se-preview');
      ck(`${name}: preview shows the letter`, true);
      await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForSelector('#student-emails [role="status"]');
      await p.getByRole('button', { name: 'Turn it on' }).click(); await p.waitForSelector('text=/The welcome email is on/', { timeout: 20000 });
      ck(`${name}: turned on`, (await p.locator('.se-state.on').count()) === 1);
    } else ck(`${name}: it stays on after a reload`, (await p.locator('.se-state.on').count()) === 1);
    ck(`${name}: no sideways scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    await p.screenshot({ path: `${__dirname}/out/student-emails-${name}.png`, fullPage: true });
    ck(`${name}: no page errors`, !errs.length); if (errs.length) console.log(errs); await ctx.close();
  }
  await b.close();
  const log = fs.readFileSync(__dirname + '/out/mock.log', 'utf8');
  ck('the welcome email became a Kit sequence (mock only)', log.includes('KIT SEQUENCE CREATED') && log.includes(`Welcome · Browser Welcome Course`));
  console.log(series);
  process.exit(bad ? 1 : 0);
})();
