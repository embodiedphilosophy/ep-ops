// Ads › Settings › Morning rules in a browser (run by ads-account.sh, phase b, after ads-board.cjs: Meta key set, the mock's 'account' world, live changes off).
// Settings opens on Morning rules; before anyone chooses it says the detailed controls decide; choosing Nobody saves and says so; choosing Ops asks first and Cancel changes nothing;
// "Leave alone" saves; the stop switch; Rebecka (Ads role) can read it but not change it; Floss can't open it; 390px without sideways scrolling; nothing is written to Meta. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out'), META = 'http://localhost:4556';
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const writes = async () => (await (await fetch(`${META}/__log`)).json()).requests.filter(r => r.write).length;

(async () => {
  fs.mkdirSync(path.join(OUT, 'ads'), { recursive: true });
  const w0 = await writes().catch(() => 0);
  const b = await chromium.launch();
  const as = async (c, vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.answer = true; p.dialogs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.dialogs.push(d.message()); p.answer ? d.accept() : d.dismiss(); }); return p; };
  const ready = async pg => { await pg.waitForSelector('section[aria-label="Who applies the morning rules"]'); };
  const sec = pg => pg.locator('section[aria-label="Who applies the morning rules"]');

  console.log('-- director, 1360px');
  const p = await as(DIRECTOR);
  await p.goto(U + '/ops/ads?view=settings'); await ready(p);
  ck('Settings opens on Morning rules', /Morning rules/.test(await p.locator('.ads-subnav a[aria-current=page]').innerText().catch(() => '')));
  let t = await sec(p).innerText();
  ck('before anyone chooses, nothing is picked and it says the detailed controls decide', (await p.locator('input[name="rules-by"]:checked').count()) === 0 && /detailed controls decide/.test(t), t.slice(0, 300));
  ck('the rules are stated with 1.2× and 1.5×', /under 1\.2×/.test(t) && /1\.5× or more/.test(t));
  ck('three choices: Make, Ops, Nobody', (await p.locator('input[name="rules-by"]').count()) === 3);
  const camps = p.locator('section[aria-label="Campaigns the rules cover"]');
  ck('the running sales and lead campaigns are listed', (await camps.locator('.rules-camps li').count()) > 0, (await camps.innerText()).slice(0, 300));

  p.answer = false;
  await p.locator(`input[name="rules-by"][value="ops"]`).click({ force: true }).catch(() => {}); await p.waitForTimeout(600);
  ck('choosing Ops asks first; Cancel changes nothing', p.dialogs.length === 1 && /Let Ops pause and raise/.test(p.dialogs[0]) && (await p.locator('input[name="rules-by"]:checked').count()) === 0);
  p.answer = true;
  await p.locator(`input[name="rules-by"][value="nobody"]`).click({ force: true }); await p.waitForSelector('text=Saved:');
  t = await sec(p).innerText();
  ck('choosing Nobody saves, with who and when', /Saved: Nobody/.test(t) && /Set by /.test(t), t.slice(0, 400));
  ck('it says nothing changes by itself', /What happens tomorrow morning/.test(t) && !/detailed controls decide/.test(t));
  const n = (await camps.locator('.rules-camps li .n').first().innerText()).trim();
  await camps.locator(".rules-camps li input[type=checkbox]").first().click(); await p.waitForSelector(`text=is left alone`);
  ck('“Leave alone” saves and the campaign says so', /Left alone/.test(await camps.locator('.rules-camps li').first().innerText()), n);
  await p.reload(); await ready(p);
  ck('after a reload: Nobody is still chosen and the campaign still left alone', (await p.locator('input[name="rules-by"][value="nobody"]').isChecked()) && (await camps.locator('.rules-camps li input[type=checkbox]').first().isChecked()));
  const stop = p.locator('section[aria-label="Stop every automatic change"]');
  await stop.getByRole('button', { name: 'Stop every automatic change' }).click(); await p.waitForSelector('text=Every automatic change is stopped.');
  ck('the stop switch turns on', /Stopped/.test(await stop.innerText()));
  await stop.getByRole('button', { name: 'Let automatic changes happen again' }).click(); await p.waitForSelector('text=Automatic changes can happen again.');
  ck('and off again', /Not stopped/.test(await stop.innerText()));
  await p.screenshot({ path: path.join(OUT, 'ads', 'rules-1360.png'), fullPage: true });
  ck('no page errors', p.errs.length === 0, p.errs.join(' | '));

  console.log('-- what a sign-up is worth');
  const sv = p.locator('section[aria-label="What a sign-up is worth"]');
  ck('the panel shows the three values ($3, $2, $5)', (await sv.locator('input[type=number]').count()) === 3 && (await sv.locator('input').nth(0).inputValue()) === '3' && (await sv.locator('input').nth(1).inputValue()) === '2' && (await sv.locator('input').nth(2).inputValue()) === '5');
  await sv.locator('input').nth(0).fill('4'); await sv.getByRole('button', { name: 'Save values' }).click();
  await p.waitForSelector('text=the morning rules use these values from tomorrow');
  await p.reload(); await ready(p);
  ck('a saved value is kept ($4 a lead)', (await p.locator('section[aria-label="What a sign-up is worth"] input').nth(0).inputValue()) === '4');
  const sbad = await fetch(U + '/api/ops/ads-rules-by', { method: 'POST', headers: { Cookie: `ep_ops=${DIRECTOR}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'values', values: { lead_cents: 999999 } }) });
  ck('a value over $500 is refused', sbad.status === 400);

  console.log('-- other people');
  const rb = await as(cookie('rebecka@example.com')); await rb.goto(U + '/ops/ads?view=settings'); await ready(rb);
  ck('Rebecka (Ads role) can read it but not change it', (await rb.locator('input[name="rules-by"]:disabled').count()) === 3 && /Only directors can change this/.test(await sec(rb).innerText()) && (await rb.getByRole('button', { name: /automatic change/ }).count()) === 0);
  const fl = await as(cookie('floss@example.com')); await fl.goto(U + '/ops/ads?view=settings', { waitUntil: 'domcontentloaded' });
  ck('Floss can’t open it', (await fl.locator('section[aria-label="Who applies the morning rules"]').count()) === 0);
  const api = await fetch(U + '/api/ops/ads-rules-by', { method: 'POST', headers: { Cookie: `ep_ops=${cookie('rebecka@example.com')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'by', by: 'make' }) });
  ck('Rebecka sees the sign-up values but can’t change them', (await rb.locator('section[aria-label="What a sign-up is worth"] input:disabled').count()) === 3);
  ck('the Ads role can’t change it through the API either', api.status === 403);

  console.log('-- phone, 390px');
  const ph = await as(DIRECTOR, { width: 390, height: 844 }); await ph.goto(U + '/ops/ads?view=settings'); await ready(ph);
  ck('no sideways scroll', await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  const small = await ph.$$eval('.rules-choice, .ads-rules button, .signup-value', els => els.filter(e => e.getBoundingClientRect().height < 44).length);
  ck('choices and buttons are at least 44px tall', small === 0, String(small));
  await ph.screenshot({ path: path.join(OUT, 'ads', 'rules-390.png'), fullPage: true });

  ck('nothing was written to Meta', (await writes().catch(() => 0)) === w0);
  await b.close();
  console.log(bad ? `${bad} failed` : 'ads morning rules (browser): all checks passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
