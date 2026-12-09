// Programs › Sahṛdaya Upāya: the weekend workshops outline (app/ops/programs/Weekends.js). The Saturday Open Sessions and Sunday
// Practicums show under the Sahṛdaya Upāya chip (and still under Sādhana School), as weekends side by side; a title, description and
// faculty typed there save through the program editor's own save (mock only), the reminder emails follow the faculty, and the save
// says Circle isn't switched on. Floss sees it too; Ichha (no event editing) gets the list without the outline. Phone width. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const SU = `${U}/ops/programs?program=sahridaya`;
(async () => {
  const b = await chromium.launch();
  const open = async (c, vp = { width: 1360, height: 1000 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const get = (p, s) => p.evaluate(async s => (await fetch(`/api/ops/program?series=${s}`)).json(), s);
  const p = await open(cookie);

  await p.goto(SU); await p.waitForSelector('.wk-list > li', { timeout: 15000 });
  ck('the Sahṛdaya Upāya chip lists the Open Sessions and Practicums', await p.locator('.pg-name', { hasText: 'Open Session 1' }).count() === 1 && await p.locator('.pg-name', { hasText: 'Practicum 1' }).count() === 1);
  await p.goto(`${U}/ops/programs?program=sadhana&layout=list`); ck('the weekend workshops still show under Sādhana School', await p.locator('.pg-name', { hasText: 'Open Session 1' }).count() === 1);
  ck('no outline under Sādhana School', await p.locator('.wk').count() === 0);
  await p.goto(SU); await p.waitForSelector('.wk-list > li', { timeout: 15000 });
  ck('three weekends, each a Saturday and a Sunday side by side', await p.locator('.wk-list > li').count() === 3 && await p.locator('.wk-list > li').first().locator('.wk-day').count() === 2);
  const w2 = p.locator('.wk-list > li').nth(1);
  ck('nothing changed: the save button says so', /No changes/.test(await w2.locator('.bar .chip.primary').innerText()));

  // Edit the second weekend straight in the outline
  await w2.locator('.wk-day').nth(0).locator('input[aria-label$="title"]').fill('Beneath the pose');
  await w2.locator('.wk-day').nth(0).locator('textarea').fill('An open session on what the body already knows.');
  const fp = w2.locator('.wk-day').nth(1).locator('.fp input');
  await fp.fill('Tova Olsson'); await fp.press('Enter');
  await fp.fill('Nataraj Chaitanya'); await fp.press('Enter');
  ck('the faculty picker shows the names as chips', (await w2.locator('.wk-day').nth(1).locator('.fp-chip').count()) === 2);
  await w2.locator('.wk-day').nth(1).locator('.fp-chip', { hasText: 'Nataraj' }).getByRole('button', { name: /^Take / }).click();
  ck('× takes a name off', (await w2.locator('.wk-day').nth(1).locator('.fp-chip').count()) === 1);
  ck('a changed weekend is marked and can be saved', await p.locator('.wk-list > li.changed').count() === 1 && /Save this weekend/.test(await w2.locator('.bar .chip.primary').innerText()));
  await w2.locator('.bar .chip.primary').click();
  await p.waitForFunction(() => /Saved/.test(document.querySelectorAll('.wk-list > li')[1]?.querySelector('.bar .hint')?.innerText || ''), null, { timeout: 20000 });
  const msg = await p.locator('.wk-list > li').nth(1).locator('.bar .hint').innerText();
  ck('the save says the website follows', /website/.test(msg), msg);
  ck('the save says Circle isn’t switched on (the Open Session is taught in Circle)', /Circle isn’t switched on/.test(msg), msg);
  const os = await get(p, 'ss-open-sessions'), pr = await get(p, 'su-practicum');
  const sat = os.sessions[1], sun = pr.sessions[1];
  ck('Saturday’s title and description saved', sat.values['Module Title'] === 'Beneath the pose' && sat.values.Summary.startsWith('An open session'), JSON.stringify(sat.values));
  ck('Sunday’s faculty saved', sun.values['Teachers & Hosts'] === 'Tova Olsson', sun.values['Teachers & Hosts']);
  ck('Sunday’s reminder emails follow its faculty', /tova/i.test(sun.values['Teacher/Host Emails'] || ''), sun.values['Teacher/Host Emails']);
  ck('the other sessions are untouched', os.sessions[0].values['Module Title'] === '' && pr.sessions[2].values['Teachers & Hosts'] === '');
  const log = fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
  ck('nothing was written to Circle', !/CIRCLE WRITE/.test(log));
  ck('after saving the weekend is clean again', await p.locator('.wk-list > li.changed').count() === 0);
  ck('no page errors (director)', !p.errs.length, p.errs.join());

  // Roles
  const fl = await open(as('floss@example.com')); await fl.goto(SU); await fl.waitForSelector('.wk-list > li', { timeout: 15000 });
  ck('Floss gets the outline', await fl.locator('.wk-list > li').count() === 3);
  const ic = await open(as('ichha@example.com')); await ic.goto(SU); await ic.waitForSelector('.pg-table');
  ck('Ichha gets the list but no outline', await ic.locator('.wk').count() === 0);

  // Phone
  const ph = await open(cookie, { width: 390, height: 800 }); await ph.goto(SU); await ph.waitForSelector('.wk-list > li', { timeout: 15000 });
  ck('phone: no sideways scroll', !(await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  ck('phone: Saturday and Sunday stack', await ph.evaluate(() => { const d = document.querySelectorAll('.wk-list > li')[0].querySelectorAll('.wk-day'); return d[1].getBoundingClientRect().top > d[0].getBoundingClientRect().bottom - 1; }));
  await ph.screenshot({ path: path.join(__dirname, 'out/weekends-phone.png'), fullPage: true });
  await p.screenshot({ path: path.join(__dirname, 'out/weekends.png'), fullPage: true });
  await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
