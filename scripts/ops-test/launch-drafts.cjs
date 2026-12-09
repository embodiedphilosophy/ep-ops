// Save a launch halfway and carry on later (Jake, Dec 2026): the wizard's "Save for later" keeps its answers in the Launch Drafts
// tab, "Saved for later" lists it on the program's Launch tab, Continue reopens it at the step it stopped with the same answers,
// Discard drops it, and creating a launch from a draft takes it off the list. Nothing reaches Kit until "Create the launch".
// Desktop and phone. Mock only; needs a fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const LOG = path.join(__dirname, 'out/mock.log'), kitWrites = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '').split('\n').filter(l => /KIT (DRAFT|TAG) CREATED/.test(l)).length;
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const W = 'section[aria-label="New launch"]:visible', S = 'section[aria-label="Saved for later"]:visible';
(async () => {
  const b = await chromium.launch();
  for (const [label, vp] of [['desktop', { width: 1360, height: 1000 }], ['phone', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', dl => dl.accept());
    await p.goto(U + '/ops/programs?layout=list'); await p.waitForSelector('.pg-table', { timeout: 90000 });
    const href = await p.locator('.pg-name', { hasText: /^Sādhana School — / }).first().getAttribute('href');
    const tab = U + href.split('?')[0] + '?tab=launch';
    await p.goto(tab); await p.waitForSelector('section[aria-label="What a launch is"]:visible', { timeout: 60000 });
    const name = `Half-done ${label} ${Date.now() % 10000}`, before = kitWrites();
    // Start, change the name, step to the audience (the emails step), then save for later
    await p.getByRole('button', { name: 'New launch' }).click(); await p.waitForSelector(W);
    await p.locator(`${W} input`).first().fill(name);
    await p.getByRole('button', { name: 'Next: key dates' }).click();
    await p.locator(`${W} input[placeholder="https://…"]`).fill('https://embodiedphilosophy.com/lp/test-draft');
    await p.getByRole('button', { name: 'Next: audience' }).click(); await p.waitForSelector(`${W} >> text=Who gets the emails`);
    await p.getByRole('button', { name: 'Save for later' }).click();
    await p.waitForSelector(S, { timeout: 30000 });
    const list = await p.locator(S).innerText();
    ck(`${label}: the half-done launch is under "Saved for later"`, list.includes(name), list.slice(0, 200));
    ck(`${label}: it says where it stopped`, /step 3 of 4 \(audience\)/.test(list), list.slice(0, 300));
    ck(`${label}: saving made nothing in Kit`, kitWrites() === before);
    // Reload (another visit) and carry on: same step, same answers
    await p.goto(tab); await p.waitForSelector(S, { timeout: 60000 });
    await p.locator(`${S} li`, { hasText: name }).getByRole('button', { name: 'Continue' }).click();
    await p.waitForSelector('section[aria-label="New launch"]:visible >> text=Who gets the emails');
    ck(`${label}: Continue reopens it at the audience step`, (await p.locator('section[aria-label="New launch"]:visible h2').innerText()).includes('step 3 of 4'));
    await p.getByRole('button', { name: 'Back' }).click();
    ck(`${label}: the landing page link it had is still there`, await p.locator(`${W} input[placeholder="https://…"]`).inputValue() === 'https://embodiedphilosophy.com/lp/test-draft');
    await p.getByRole('button', { name: 'Back' }).click();
    ck(`${label}: and the name`, await p.locator(`${W} input`).first().inputValue() === name);
    if (label === 'desktop') {
      // Finish it: create the launch from the draft (mock Kit), and the draft leaves the list
      await p.getByRole('button', { name: 'Next: key dates' }).click(); await p.getByRole('button', { name: 'Next: audience' }).click();
      await p.getByRole('button', { name: 'Next: review' }).click(); await p.waitForSelector(`${W} >> text=Check each step`);
      const pre = kitWrites();
      await p.getByRole('button', { name: 'Create the launch' }).click(); await p.waitForURL(/[?&]id=L\d+/, { timeout: 60000 });
      ck(`${label}: Create the launch is what makes the Kit drafts (the check above can see Kit)`, kitWrites() > pre);
      await p.goto(tab); await p.waitForSelector('section[aria-label="Launches"]:visible', { timeout: 60000 });
      ck(`${label}: once created, it's a launch and no longer "Saved for later"`, (await p.locator('section[aria-label="Launches"]:visible').innerText()).includes(name) && !(await p.locator(S).allInnerTexts()).join(' ').includes(name));
    } else {
      // Leave it again, then discard it
      await p.getByRole('button', { name: 'Cancel' }).click(); await p.waitForSelector(S);
      await p.locator(`${S} li`, { hasText: name }).getByRole('button', { name: 'Discard' }).click();
      await p.waitForSelector(`text=Discarded “${name}”`);
      ck(`${label}: Discard takes it off the list`, !(await p.locator(S).allInnerTexts()).join(' ').includes(name));
    }
    ck(`${label}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    ck(`${label}: no page errors`, !errs.length, errs.join(' | '));
    if (label === 'desktop') await p.screenshot({ path: path.join(__dirname, 'out/launch-drafts.png'), fullPage: true });
    await ctx.close();
  }
  await b.close(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
