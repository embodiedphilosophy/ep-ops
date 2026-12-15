// Cards (Dec 15 2026): the yoga concept card from the Sanskrit library, the card (or slides) drawn in the post preview on the left rather
// than in a box inside the panel, and the Tarka card's wordmark kept clear of a long source label. Mock only.
const { chromium } = require('./pw.cjs');
const { execSync } = require('child_process');
const fs = require('fs');
const O = __dirname + '/out';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const C = execSync(`node ${__dirname}/cookie.mjs jacob@embodiedphilosophy.com`, { env: { ...process.env, OPS_SECRET: secret } }).toString().trim();
const render = (b, f) => { execSync(`curl -s -o ${O}/${f} -w "%{http_code}" -X POST -H "Content-Type: application/json" -H "Cookie: ep_ops=${C}" --data-binary @- http://localhost:3100/api/ops/social/render`, { input: JSON.stringify(b) }); return fs.statSync(`${O}/${f}`).size; };
let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
(async () => {
  t('a concept card draws (term only)', render({ template: 'concept', colourway: 'Pine', size: '4:5', concept_id: 'C009' }, 'card-concept.png') > 20000);
  t('a concept card draws with a verse', render({ template: 'concept', colourway: 'Ivory', size: '4:5', concept_id: 'C009', with_verse: true }, 'card-concept-verse.png') > 20000);
  t('a concept card draws at 9:16', render({ template: 'concept', colourway: 'Terra', size: '9:16', concept_id: 'C012' }, 'card-concept-916.png') > 20000);
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); await c.addCookies([{ name: 'ep_ops', value: C, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/ops/publish?view=compose&date=2026-12-22', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  await p.locator('.ops-se-modal button:has-text("Make a card")').click(); await p.waitForTimeout(800);
  t('Yoga concept card is offered', await p.locator('.ops-tpl button:has-text("Yoga concept card")').count() === 1);
  await p.locator('.ops-tpl button:has-text("Yoga concept card")').click(); await p.waitForTimeout(800);
  await p.fill('.ops-tpl .pick input', 'vibration'); await p.waitForTimeout(1200);
  await p.locator('.ops-tpl .pick li button').first().click(); await p.waitForTimeout(3500);
  const src = await p.locator('.cmp-phone .frame img').getAttribute('src').catch(() => '');
  t('the card is drawn in the post preview on the left', /^blob:/.test(src || ''), src);
  t('no second preview inside the panel', await p.locator('.ops-tpl img').count() === 0);
  await p.screenshot({ path: O + '/card-preview.png' });
  await p.locator('.ops-tpl input[type=checkbox]').check(); await p.waitForTimeout(3500);
  t('ticking the verse redraws the preview', /^blob:/.test(await p.locator('.cmp-phone .frame img').getAttribute('src') || ''));
  await p.locator('.ops-tpl button:has-text("Close")').click(); await p.waitForTimeout(500);
  t('closing the panel takes the unsaved preview away', await p.locator('.cmp-phone .frame img').count() === 0);
  t('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
