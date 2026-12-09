// Programs as an outline (app/ops/programs/Outline.js, lib/ops/programoutline.js): Wisdom School by year (the year's project)
// with monthly lectures and learning pathways; Sādhana School with its weekend workshops section; Special Events (without the
// one-off Open Sessions); each item unfolding to edit right there: a pathway gets the whole program editor (a session's title
// saved), a single lecture gets the session editor (title, faculty saved, mock sheet); the Join row on each; Outline / List /
// Calendar; Ichha reads only; phone width. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  const open = async (c, vp = { width: 1360, height: 1000 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const p = await open(cookie);
  await p.goto(U + '/ops');
  // The mock's Inner Pilgrimage becomes a Wisdom School learning pathway (Part of)
  const g0 = await p.evaluate(async () => (await fetch('/api/ops/program?series=ws-inner-pilgrimage')).json());
  await p.evaluate(async b => fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), { action: 'shared', series: 'ws-inner-pilgrimage', changes: { 'Parent Program': 'Wisdom School' }, before: { 'Parent Program': g0.shared['Parent Program'] } });

  await p.goto(U + '/ops/programs?program=wisdom'); await p.waitForSelector('.ol-sec');
  const secs = await p.locator('.ol-sec-head h2').allInnerTexts();
  ck('Wisdom School is laid out by year, with the year’s project', secs.some(t => /^2026 · The Pilgrimage Project$/.test(t)) || secs.some(t => /^2027 · The Attention Project$/.test(t)), secs.join(' | '));
  const groups = await p.locator('.ol-group h3').allInnerTexts();
  ck('…then monthly lectures and learning pathways', groups.some(t => /Monthly lectures/i.test(t)) && groups.some(t => /Learning pathways/i.test(t)), groups.join(' | '));
  ck('By program is the lit view, with By session and Calendar beside it, and no List', (await p.locator('nav[aria-label="Show"] a[aria-current=page]').innerText()) === 'By program' && await p.locator('nav[aria-label="Show"] a').count() === 3 && await p.locator('nav[aria-label="Show"] a', { hasText: /^List$/ }).count() === 0);
  ck('nothing is drawn inside an item until it’s opened', await p.locator('.ol-body').count() === 0);
  // A pathway unfolds into the program editor; a session's title saves from here
  const path0 = p.locator('.ol-group', { hasText: 'Learning pathways' }).locator('.ol-item').first();
  await path0.locator('summary').click(); await path0.locator('.ops-modules li').first().waitFor({ timeout: 15000 });
  ck('a pathway unfolds into its sessions, editable here', await path0.locator('.ops-modules li').count() === 3 && await path0.locator('.fp').count() >= 3);
  ck('with its Join row (Create Zoom link)', /Zoom link/.test(await path0.locator('.ol-zoom').innerText()));
  await path0.locator('.ops-modules li').first().locator('input[aria-label$="module title"]').fill('Leaving home');
  await path0.locator('#modules .bar .chip.primary').click();
  await p.waitForFunction(() => /Saved/.test([...document.querySelectorAll('.ol-item #modules .bar .hint')].map(x => x.innerText).join(' ')), null, { timeout: 20000 });
  const g1 = await p.evaluate(async () => (await fetch('/api/ops/program?series=ws-inner-pilgrimage')).json());
  ck('the pathway session’s title saved from the outline', g1.sessions[0].values['Module Title'] === 'Leaving home');
  // A monthly lecture unfolds into the session editor
  const lec = p.locator('.ol-group', { hasText: 'Monthly lectures' }).locator('.ol-item').first();
  await lec.locator('summary').click(); await lec.locator('.ol-session input').first().waitFor({ timeout: 15000 });
  await lec.locator('.ol-session label', { hasText: 'Title' }).locator('input').fill('Return to the Source');
  const fp = lec.locator('.ol-session .fp input'); await fp.fill('Mary Reilly Nichols'); await fp.press('Enter');
  await lec.locator('.ol-session .bar .chip.primary').click();
  await p.waitForFunction(() => /Saved|saved/.test([...document.querySelectorAll('.ol-session .bar .hint')].map(x => x.innerText).join(' ')), null, { timeout: 20000 });
  const log = fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
  ck('the lecture’s title and faculty saved from the outline', /WROTE .*Return to the Source/.test(log) && /WROTE .*Mary Reilly Nichols/.test(log));
  // Sādhana School: the weekend workshops section, editable here
  await p.goto(U + '/ops/programs?program=sadhana'); await p.waitForSelector('.ol-sec');
  const ssec = await p.locator('.ol-sec-head h2').allInnerTexts();
  ck('Sādhana School is laid out by school year, its seasons labelled', ssec.some(t => /^Sādhana School 20\d\d–\d\d$/.test(t)) && /(Fall|Winter|Spring|Summer) 20\d\d/.test(await p.locator('.ol-label').first().textContent()), ssec.join(' | '));
  ck('Sādhana School has its weekend workshops section', ssec.includes('Weekend workshops'));
  const season = p.locator('.ol-item', { hasText: 'Many Faces' }).first();
  await season.locator('summary').click(); await season.locator('.ops-modules li').first().waitFor({ timeout: 15000 });
  ck('a season unfolds into its sessions, editable here', await season.locator('.ops-modules li').count() === 3);
  await p.locator('.wk-list > li').first().waitFor({ timeout: 15000 });
  ck('…with the weekends editable right there', await p.locator('.wk-list > li .wk-day').count() >= 2);
  // All: every program by the month it starts, each unfolding to edit; By session: every session by day, each its own editor
  await p.goto(U + '/ops/programs'); await p.waitForSelector('.ol-sec');
  const asec = await p.locator('.ol-sec-head h2').allInnerTexts();
  ck('All opens as the outline, a section per month', asec.length > 1 && asec.filter(t => t !== 'No dates yet').every(t => /^[A-Z][a-z]+ 20\d\d$/.test(t)), asec.join(' | '));
  const monthsInOrder = asec.filter(t => t !== 'No dates yet').map(t => Date.parse(`1 ${t}`));
  ck('…in date order', monthsInOrder.every((d, i) => !i || d > monthsInOrder[i - 1]));
  ck('…with By program lit, and By session beside it', (await p.locator('nav[aria-label="Show"] a[aria-current=page]').innerText()) === 'By program');
  const ats = await p.locator('.ol-title').allInnerTexts();
  ck('a weekend workshop is one row, by its title', ats.some(t => /^\S.* \(SS Workshop\)$/.test(t)) && !ats.some(t => /^(Open Session|Practicum)$/.test(t)), ats.join(' | '));
  const wk = p.locator('.ol-item', { hasText: '(SS Workshop)' }).first();
  ck('…showing its Saturday and Sunday', / & /.test(await wk.locator('.ol-meta').innerText()));
  await wk.locator('summary').click(); await wk.locator('.ops-modules li').first().waitFor({ timeout: 15000 });
  ck('…and unfolding into both, the Open Session and the Practicum, to edit together', await wk.locator('.ops-modules li').count() === 2);
  const ser = p.locator('.ol-item', { hasText: 'Many Faces' }).first();
  await ser.locator('summary').click(); await ser.locator('.ops-modules li').first().waitFor({ timeout: 15000 });
  ck('a program in All unfolds into its whole editor', await ser.locator('.ops-modules li').count() === 3 && await ser.locator('#settings').count() === 1);
  await p.getByRole('link', { name: 'By session' }).click(); await p.waitForURL(/layout=sessions/); await p.waitForSelector('.ol-sec');
  const stitles = await p.locator('.ol-item').count();
  ck('By session lists every session, more rows than programs', stitles > (await p.locator('.ol-sec-head .sub').allInnerTexts()).length);
  const one = p.locator('.ol-item', { hasText: 'Many Faces' }).first();
  ck('…each says which program it belongs to', /Many Faces/.test(await one.locator('.ol-label').textContent()));
  await one.locator('summary').click(); await one.locator('.ops-modules li').first().waitFor({ timeout: 15000 });
  ck('a program’s session unfolds into just that session', await one.locator('.ops-modules li').count() === 1 && await one.locator('#settings').count() === 0);
  await one.locator('.ops-modules li textarea').fill('Edited from the day view.');
  await one.locator('#modules .bar .chip.primary').click();
  await p.waitForFunction(() => /Saved/.test([...document.querySelectorAll('.ol-item #modules .bar .hint')].map(x => x.innerText).join(' ')), null, { timeout: 20000 });
  ck('…and saves from there', /WROTE .*Edited from the day view/.test(fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8')));
  const single = p.locator('.ol-item', { hasText: 'A Number for a Date' }).first();
  await single.locator('summary').click(); await single.locator('.ol-session input').first().waitFor({ timeout: 15000 });
  ck('a single event unfolds into its session editor', await single.locator('.ol-session input[type=date]').count() === 1);

  // Meditation Pass: by year, then a month at a time, each month's Mondays edited together
  await p.goto(U + '/ops/programs?program=meditation'); await p.waitForSelector('.ol-sec');
  const msec = await p.locator('.ol-sec-head h2').allInnerTexts(), mtitles = await p.locator('.ol-title').allInnerTexts();
  ck('Meditation Pass is laid out by year, then by month', msec.every(t => /^Meditation Pass 20\d\d$/.test(t)) && mtitles.length > 0 && mtitles.every(t => /^[A-Z][a-z]+ 20\d\d$/.test(t)), `${msec.join(' | ')} / ${mtitles.join(' | ')}`);
  const mon = p.locator('.ol-item').first(), nMon = Number(((await mon.locator('.ol-meta').innerText()).match(/^(\d+) Monday/) || [])[1]);
  await mon.locator('summary').click(); await mon.locator('.ops-modules li').first().waitFor({ timeout: 15000 });
  ck('a month unfolds into its Mondays, and only those', await mon.locator('.ops-modules li').count() === nMon && nMon > 0, `${nMon}`);
  ck('…with nothing program-wide to change there', await mon.locator('#settings').count() === 0 && await mon.getByRole('button', { name: '+ Add a session' }).count() === 0);
  await mon.locator('.ops-modules li').first().locator('textarea').fill('A quiet sit for the new month.');
  await mon.locator('#modules .bar .chip.primary').click();
  await p.waitForFunction(() => /Saved/.test([...document.querySelectorAll('.ol-item #modules .bar .hint')].map(x => x.innerText).join(' ')), null, { timeout: 20000 });
  ck('a Monday’s description saves from the month', /WROTE .*A quiet sit for the new month/.test(fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8')));
  // Special Events
  await p.goto(U + '/ops/programs?program=special'); await p.waitForSelector('.ol-sec');
  const sp = await p.locator('.ol-title').allInnerTexts();
  ck('Special Events lists the special events, not the one-off Open Sessions', sp.some(t => /Meditation Resolution/.test(t)) && !sp.some(t => /Open Session|Practicum/.test(t)), sp.join(' | '));
  // Living Room Lectures: a year at a time, each lecture named by its month, editable in place
  await p.goto(U + '/ops/programs?program=lrl'); await p.waitForSelector('.ol-sec');
  const lrlSecs = await p.locator('.ol-sec h2, .ol-sec h3').allInnerTexts();
  ck('Living Room Lectures shows as an outline by year', lrlSecs.some(t => /Living Room Lectures 20\d\d/.test(t)) && await p.locator('.pg-table').count() === 0, lrlSecs.join(' | '));
  const lrlLabels = await p.locator('.ol-label').allInnerTexts();
  ck('…each lecture labelled by its month', lrlLabels.length > 0 && lrlLabels.every(t => /^(January|February|March|April|May|June|July|August|September|October|November|December)$/i.test(t.trim())), lrlLabels.join(' | '));
  const lr = p.locator('.ol-item', { hasText: 'A Number for a Date' }).first();
  await lr.locator('summary').click(); await lr.locator('.ol-session input').first().waitFor({ timeout: 15000 });
  await lr.locator('.ol-session label', { hasText: 'Title' }).locator('input').fill('Numbers and Dates');
  await lr.locator('.ol-session .bar .chip.primary').click();
  await p.waitForFunction(() => /Saved|saved/.test([...document.querySelectorAll('.ol-session .bar .hint')].map(x => x.innerText).join(' ')), null, { timeout: 20000 });
  ck('…and a lecture saves from right there', /WROTE .*Numbers and Dates/.test(fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8')));
  // The table is still there
  await p.goto(U + '/ops/programs?program=wisdom&layout=list'); await p.waitForSelector('.pg-table');
  ck('List still shows the table', await p.locator('.ol').count() === 0 && await p.locator('.pg-table tbody tr').count() > 0);
  ck('no page errors', !p.errs.length, p.errs.join());
  // Ichha reads only
  const ic = await open(as('ichha@example.com')); await ic.goto(U + '/ops/programs?program=wisdom'); await ic.waitForSelector('.ol-item');
  await ic.locator('.ol-item summary').first().click();
  ck('Ichha sees the outline but no editors', await ic.locator('.ops-modules, .ol-session, .ol-zoom').count() === 0);
  // Phone
  const ph = await open(cookie, { width: 390, height: 800 });
  await ph.goto(U + '/ops/programs?program=lrl'); await ph.waitForSelector('.ol-item'); await ph.locator('.ol-item summary').first().click(); await ph.waitForTimeout(2500);
  ck('phone: Living Room Lectures, no sideways scroll', !(await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  await ph.goto(U + '/ops/programs?program=wisdom'); await ph.waitForSelector('.ol-item');
  await ph.locator('.ol-item summary').first().click(); await ph.waitForTimeout(2500);
  ck('phone: no sideways scroll', !(await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  await ph.screenshot({ path: path.join(__dirname, 'out/outline-phone.png'), fullPage: true });
  await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
