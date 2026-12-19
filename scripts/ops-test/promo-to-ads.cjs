// Social Media › Media › Promo (Dec 19 2026): a folder per program, "Send to Ad creative" (copies pictures into Ad Campaigns › Ad creative
// for a campaign and files them under the category "Ad creative", so they leave Art and Promo), and the public route teachers see promo
// pictures through (promo only). Fresh run.sh, then `source scripts/ops-test/env.sh`. Mock only.
const { chromium } = require('./pw.cjs');
const crypto = require('crypto'), fs = require('fs');
const O = __dirname + '/out', B = 'http://localhost:3100', J = 'jacob@embodiedphilosophy.com';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = (u, who = J) => fetch(B + u, { headers: { Cookie: `ep_ops=${ck(who)}` } }).then(r => r.json());
const post = (u, body, who = J) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500)}`); if (!ok) fails++; };
const wait = ms => new Promise(z => setTimeout(z, ms));
const until = async (f, n = 15) => { let v; for (let i = 0; i < n; i++) { v = await f(); if (v) return v; await wait(3000); } return v; };

(async () => {
  const c0 = (await get('/api/ops/social?view=art&counts=1')).counts;
  const promo = await get('/api/ops/social?view=promo');
  t('Promo has pictures, and a program to file them by', promo.rows?.length >= 2 && (promo.facets?.program || []).length >= 1, promo.facets);
  const two = promo.rows.slice(0, 2), keep = promo.rows[2];
  // The public route: a promo picture, yes; plain art, no
  const pid = r => r.values.drive_file_id;
  const ok = await fetch(`${B}/api/teach/promo?id=${pid(keep)}&download=1`);
  t('a promo picture opens for anyone, as a download', ok.status === 200 && /^image\//.test(ok.headers.get('content-type') || '') && /attachment/.test(ok.headers.get('content-disposition') || ''), [ok.status, ok.headers.get('content-type')]);
  const art = (await get('/api/ops/social?view=art')).rows.find(r => r.values.drive_file_id);
  t('plain art doesn’t', (await fetch(`${B}/api/teach/promo?id=${pid(art)}`)).status === 404);
  // Send two to Ad creative
  t('someone without the Ads role can’t', (await post('/api/ops/social', { view: 'promo', sendToAds: { rows: two.map(r => ({ row: r.row })), campaign: 'Meditation Resolution (MR27)' } }, 'ichha@example.com')).status === 403);
  const s = await post('/api/ops/social', { view: 'promo', sendToAds: { rows: two.map(r => ({ row: r.row })), campaign: 'Meditation Resolution (MR27)' } });
  t('sent to Ad creative', s.ok && s.added === 2 && !s.failed?.length, s);
  const ups = await until(async () => { const u = await get('/api/ops/ads-uploads'); return (u.uploads || []).filter(x => x.for_campaign === 'Meditation Resolution (MR27)').length >= 2 ? u : null; });
  t('they’re in Ad creative, marked for the campaign', !!ups, (await get('/api/ops/ads-uploads')).uploads);
  const c1 = await until(async () => { const c = (await get('/api/ops/social?view=art&counts=1')).counts; return c.promo === c0.promo - 2 ? c : null; });
  t('and they’ve left Promo', !!c1, [c0, (await get('/api/ops/social?view=art&counts=1')).counts]);
  const again = await post('/api/ops/social', { view: 'promo', sendToAds: { rows: [{ row: keep.row }], campaign: 'Meditation Resolution (MR27)' } });
  t('a second picture adds one more', again.ok && again.added === 1, again);
  // The page: Promo with its folders, and the Send to Ad creative option when selecting
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(`${B}/ops/publish?view=library`, { waitUntil: 'networkidle' });
  await p.locator('.ops-soc-tabs a', { hasText: 'Promo' }).click(); await p.waitForSelector('.lib-folders', { timeout: 30000 });
  t('Promo shows a folder per program', /All promo/.test(await p.locator('.lib-folders').innerText()));
  await p.getByRole('button', { name: 'Select' }).click(); await p.locator('.lib-grid li').first().click(); await wait(800);
  t('selecting offers Send to Ad creative, with a campaign to choose', await p.getByRole('button', { name: /Send 1 to Ad creative/ }).count() === 1 && await p.locator('.lib-toads select').count() === 1);
  t('Done selecting is readable (light on dark)', await p.getByRole('button', { name: 'Done selecting' }).evaluate(e => getComputedStyle(e).color) === 'rgb(255, 255, 255)');
  await p.screenshot({ path: O + '/promo-to-ads.png' });
  t('no page errors', !errs.length, errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
