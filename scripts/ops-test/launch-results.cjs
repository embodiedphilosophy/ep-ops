// Launch results in a browser (run by launch-results.sh after launch-results-api.mjs main has set the world up). The launch's page (Programs › Launches › the launch) has a Results section: the four numbers, Emails with TOTAL EMAILS,
// Ads with a campaign's ad sets, All together, the chart with its table, the plain caveats; a director sees money, Floss sees only the emails' opens and clicks; 1360 and 390 px (no sideways scroll, 44px targets).
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
fs.mkdirSync(path.join(OUT, 'launch'), { recursive: true });
(async () => {
  const b = await chromium.launch();
  const id = (await (await fetch(U + '/api/ops/email/launches', { headers: { Cookie: `ep_ops=${DIR}` } })).json()).launches.find(l => /Cyber Week/.test(l.name))?.id;
  if (!id) { console.log('FAIL no Cyber Week launch (run launch-results-api.mjs main first)'); process.exit(1); }
  const as = async (c, vp) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(String(e))); return p; };
  const open = async (p, path_ = `/ops/programs?view=launches&id=${id}`) => { await p.goto(U + path_); await p.waitForSelector('#results .lr', { timeout: 30000 }); await p.waitForFunction(() => !/Reading the results/.test(document.querySelector('#results').innerText), null, { timeout: 30000 }); return p.locator('#results'); };
  const flat = async s => (await s.innerText()).replace(/\s+/g, ' ');
  for (const [name, vp] of [['desktop', { width: 1360, height: 900 }], ['phone', { width: 390, height: 800 }]]) {
    const p = await as(DIR, vp), s = await open(p), t = await flat(s);
    ck(`[${name}] Results is a section on the launch’s page, with the dates`, /Results/.test(t) && /so far|to/.test(t));
    ck(`[${name}] the four numbers: revenue $1,511, ad spend $540, after ad costs $971, back for every $1 $2.80`, /Launch revenue \$1,511/.test(t) && /Ad spend \$540/.test(t) && /Revenue after ad costs \$971/.test(t) && /Back for every \$1 of ads \$2\.80/.test(t) && /above the \$1\.50 line/.test(t), t.slice(0, 500));
    ck(`[${name}] ads-tagged sales alone are shown too ($1.02)`, /ads’ own tagged sales alone: \$1\.02/.test(t));
    ck(`[${name}] the emails table has every email, “Total emails” with $489 and 16, and the not-tied-to-one line`, (await p.locator('#results table').nth(0).locator('tbody tr').count()) >= 8 && /Total emails/.test(t) && /\$489/.test(t) && /Email, not tied to one email/.test(t));
    ck(`[${name}] the ads table: both campaigns, Meta’s numbers beside real sales, Total ads $540`, /\(CM26\)/.test(t) && /CM26R/.test(t) && /Total ads \$540/.test(t) && /Meta’s numbers/.test(t) && /Real sales/.test(t));
    ck(`[${name}] All together: emails, ads, other; total $1,511; ad cost; after ad costs`, /Other and untracked during the launch dates/.test(t) && /Total launch revenue 53 \$1,511/.test(t) && /Total ad cost/.test(t) && /After ad costs/.test(t));
    ck(`[${name}] the chart is a labelled picture with the same numbers in a table`, (await p.locator('#results svg[role="img"]').getAttribute('aria-label')).includes('table below') && (await p.locator('#results details summary').count()) === 1);
    await p.locator('#results details summary').click();
    ck(`[${name}] the table behind the chart has a row for each of the six days`, (await p.locator('#results details tbody tr').count()) === 6);
    ck(`[${name}] the caveats: 25 of 53 followed, last tag not a cause, what the sheet really records, refunds`, /25 of 53 sales/.test(t) && /last tag/.test(t) && /not proof of what caused it/.test(t) && /refunded/.test(t));
    ck(`[${name}] when each number was read`, /Sales read/.test(t) && /Meta’s numbers as of/.test(t));
    ck(`[${name}] no person anywhere`, !/marker|example\.invalid|cus_/i.test(await p.content()));
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 ? [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !(() => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) return true; return false; })()).slice(0, 4).map(e => `${e.tagName}.${String(e.className).slice(0, 40)} ${Math.round(e.getBoundingClientRect().right)} ${e.closest('#results') ? 'IN-RESULTS' : 'outside'} ${(e.innerText || '').slice(0, 20)}`).join(' | ') : '');
    ck(`[${name}] no sideways scroll on the page`, !wide, wide);
    const small = await p.evaluate(() => [...document.querySelectorAll('#results button, #results summary, #results a')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43).map(e => (e.innerText || '').slice(0, 40)));
    ck(`[${name}] every button and link in Results is at least 44px tall`, small.length === 0, small.join(' | '));
    ck(`[${name}] no page errors`, p.errs.length === 0, p.errs.join(' '));
    await p.locator('#results').screenshot({ path: path.join(OUT, 'launch', `results-${name}.png`) });
    await p.context().close();
  }
  // Floss: the emails' own numbers, no money, and a plain sentence saying why
  const f = await as(cookie('floss@example.com'), { width: 1360, height: 900 }), fs_ = await open(f), ft = await flat(fs_);
  ck('[floss] sees each email’s sent, opened and clicked, and says who sees revenue', /Sent to/.test(ft) && /Revenue and ad costs are shown to directors and the Ads role/.test(ft) && /Total emails/.test(ft));
  ck('[floss] no dollar sign anywhere in Results', !/\$/.test(ft), ft.slice(0, 300));
  await f.context().close();
  // links from Ads
  const d = await as(DIR, { width: 1360, height: 900 });
  await d.goto(U + '/ops/ads?view=creative'); await d.waitForSelector('.ads');
  ck('Creative results links to Launch results', await d.locator('a', { hasText: 'Launch results' }).count() > 0);
  await d.goto(U + '/ops/ads?view=customers'); await d.waitForSelector('.ls');
  await d.waitForTimeout(1500);
  await d.context().close();
  // Settings: the switch
  const s2 = await as(DIR, { width: 1360, height: 900 });
  await s2.goto(U + '/ops/settings?view=templates&s=email-tags'); await s2.waitForSelector('input[type=checkbox]');
  ck('Settings › Templates › Email link tags: one switch, off, with plain words', !(await s2.locator('input[type=checkbox]').isChecked()) && /Nothing is sent by switching this on/.test(await s2.locator('.ops-setbody').innerText()));
  await s2.locator('input[type=checkbox]').check(); await s2.waitForSelector('text=Switched on');
  ck('switching it on says what changes', /carry the tags/.test(await s2.locator('.ops-setbody').innerText()));
  await s2.locator('input[type=checkbox]').uncheck(); await s2.waitForSelector('text=Switched off');
  await s2.context().close();
  await b.close();
  console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
