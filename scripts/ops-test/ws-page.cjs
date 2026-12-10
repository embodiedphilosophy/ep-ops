// Wisdom School's monthly lectures and workshops share one page (embodiedphilosophy.com/wisdom-school; lib/ops/sharedpages.js):
// their cards link to it with no Build or Connect and edit its words in place (the school layout, opened with what the website
// shows, tier lists one per line, price placeholders explained); Save writes the live Site Landing Pages row wisdom-school, logs
// it and refreshes the site; learning pathways keep their own Build and Connect; Build is refused for the shared page; phone
// width. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const logText = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['desktop', { width: 1360, height: 1000 }], ['phone', { width: 390, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const api = body => p.evaluate(async bd => { const r = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd) }); return { status: r.status, ...(await r.json()) }; }, body);
    await p.goto(U + '/ops/programs?program=wisdom'); await p.waitForSelector('.ol-item');
    const lecture = p.locator('.ol-group, .ol-sec').filter({ has: p.locator('h3', { hasText: /Monthly lectures/ }) }).locator('.ol-item').first();
    await lecture.locator('summary').first().click();
    const lp = lecture.locator('.ol-lp'); await lp.locator('a.ol-link').waitFor({ timeout: 20000 });
    ck(`${name}: a monthly lecture's card links to the Wisdom School page`, /\/wisdom-school$/.test(await lp.locator('a.ol-link').getAttribute('href')));
    ck(`${name}: …with no Build or Connect, and says it's shared`, await lp.getByRole('button', { name: /Build a landing page|Connect an existing page/ }).count() === 0 && /shared by its lectures and workshops/.test(await lp.innerText()));
    const pathway = p.locator('.ol-sec').filter({ has: p.locator('h3', { hasText: /Learning pathways/ }) }).locator('.ol-item').first();
    if (await pathway.count()) {
      await pathway.locator('summary').first().click(); await pathway.locator('.ol-lp').waitFor({ timeout: 20000 });
      ck(`${name}: a learning pathway keeps its own page (no shared link)`, !/wisdom-school$/.test(await pathway.locator('.ol-lp a.ol-link').getAttribute('href').catch(() => '') || ''));
    }
    await lp.getByRole('button', { name: 'Edit the page' }).click();
    const ed = lp.locator('.lp-ed'); await ed.waitFor({ timeout: 20000 });
    const lede = ed.locator('.lp-sec', { hasText: 'The top of the page' }).locator('label', { hasText: 'Opening sentence' }).locator('textarea');
    ck(`${name}: the form opens with what the page says now`, (await lede.inputValue()).startsWith('Contemplative study for modern life'));
    const plus = ed.locator('.lp-sec', { hasText: 'Two ways to join' }).locator('label', { hasText: 'Wisdom School Plus includes' }).locator('textarea');
    ck(`${name}: …the tier lists one per line, with the hours placeholder`, /Every learning pathway \(\{hours\} hours\)/.test(await plus.inputValue()) && (await plus.inputValue()).split('\n').length >= 2);
    ck(`${name}: …explains the price placeholders, and it's live at /wisdom-school`, /\{wisdomYear\}/.test(await ed.innerText()) && /embodiedphilosophy\.com\/wisdom-school/.test(await ed.locator('.lp-top').innerText()) && /Live/.test(await ed.locator('.lp-top').innerText()));
    await lede.fill(`Contemplative study for modern life, ${name}.`);
    await plus.fill('Everything in Wisdom School\nEvery learning pathway ({hours} hours)\nA new line');
    await ed.getByRole('button', { name: 'Save the landing page' }).click();
    await p.waitForFunction(() => /Saved/.test([...document.querySelectorAll('.lp-ed .bar .hint')].map(x => x.innerText).join(' ')), null, { timeout: 20000 });
    const log = logText(), mine = log.split('\n').filter(l => /Site Landing Pages/.test(l) && /wisdom-school/.test(l)).join('\n');
    ck(`${name}: saved to the wisdom-school row as live, logged, site refreshed`, /WROTE 'Site Landing Pages'/.test(mine) && /APPENDED Change Log.*Site Landing Pages/.test(log) && /SITE REVALIDATE POST secret ok/.test(log), mine.slice(0, 300));
    await p.reload(); await p.waitForSelector('.ol-item');
    const again = await api({ action: 'build', series: 'wisdom-school', slug: 'wisdom-school-x', pricing: { kind: 'free' } });
    ck(`${name}: Build is refused for the shared page`, again.status === 400 && /one page for all/.test(again.error || ''), JSON.stringify(again).slice(0, 200));
    ck(`${name}: no sideways scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    ck(`${name}: no page errors`, !errs.length, errs.join(' | '));
    await ctx.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
