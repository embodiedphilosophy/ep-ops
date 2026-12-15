// Ads › Settings › Auto-start, in the app (needs run.sh running with MOCK_META=ready so the Ads database and a Meta key exist; env.sh sourced):
//   MOCK_META=ready bash scripts/ops-test/run.sh --no-build; source scripts/ops-test/env.sh; MOCK_META=ready node scripts/ops-test/ads-autostart.cjs
// Off by default; a director switches it on (after a plain question) and off; the Ads role reads but cannot change it; others are refused; the morning job's preview
// reports what it would do and changes nothing; phone width.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, ''), REB = cookie('rebecka@example.com'), IRENE = cookie('irene@example.com');
const api = async (c, body) => { const r = await fetch(U + '/api/ops/ads-autostart', { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${c}` }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
(async () => {
  let r = await api(DIR); ck('a director reads it: off by default', r.status === 200 && r.json.on === false && r.json.can_edit === true, JSON.stringify(r.json));
  ck('the Ads role reads it but cannot edit', (await api(REB)).json.can_edit === false);
  ck('the Ads role cannot switch it', (await api(REB, { on: true })).status === 403);
  ck('someone without the role is refused', (await api(IRENE)).status === 403);
  ck('a director must say on or off', (await api(DIR, { on: 'yes' })).status === 400);
  const b = await chromium.launch(), errs = [];
  for (const [vw, w, h] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, ...(vw === 'phone' ? { isMobile: true } : {}) }); await c.addCookies([{ name: 'ep_ops', value: DIR, url: U }]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(`${U}/ops/ads?view=settings&part=autostart`, { waitUntil: 'networkidle' });
    await p.getByText('Start planned campaigns by themselves?').waitFor();
    const word = vw === 'desktop' ? /Off\./ : /On\./;   // the phone pass comes after the desktop pass switched it on
    ck(vw + ': says ' + (vw === 'desktop' ? 'Off' : 'On') + ', and that ceilings are not set', word.test(await p.locator('.ads-mode').innerText()) && /ceilings/.test(await p.locator('.ads-mode').innerText()));
    if (vw === 'desktop') {
      await p.getByRole('button', { name: 'Switch on' }).click(); await p.getByText(/^On\./).waitFor({ timeout: 15000 });
      ck('switched on: says so, and that live changes are off here', /On\./.test(await p.locator('.ads-mode').innerText()) && /Live changes are off/.test(await p.locator('.ads-mode').innerText()));
      ck('it is saved (API)', (await api(DIR)).json.on === true);
      await p.screenshot({ path: path.join(OUT, 'ads-autostart-desktop.png') });
    }
    ck(vw + ': no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await c.close();
  }
  const cr = await b.newContext(); await cr.addCookies([{ name: 'ep_ops', value: REB, url: U }]); const pr = await cr.newPage();
  await pr.goto(`${U}/ops/ads?view=settings&part=autostart`, { waitUntil: 'networkidle' }); await pr.getByText('Start planned campaigns by themselves?').waitFor();
  ck('the Ads role sees the switch disabled', await pr.getByRole('button', { name: 'Switch off' }).isDisabled() && /Directors switch this/.test(await pr.locator('main').first().innerText()));
  r = await api(DIR, { on: false }); ck('a director switches it off again', r.status === 200 && r.json.on === false);
  // the morning job's preview: nothing due today in the mock, so it reports an empty list and changes nothing
  const m = await (await fetch(`${U}/api/ops/ads-rules?key=mock-cron-secret&dry=1`)).json();
  ck('the morning job preview carries the auto-start report and no error', m.start && Array.isArray(m.start.results) && m.start.on === false, JSON.stringify(m).slice(0, 200));
  await b.close(); ck('no page errors', errs.length === 0, errs.join());
  console.log(bad ? `\n${bad} FAILED` : '\nads autostart (app): ok'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
