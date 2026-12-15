// The EP Sanskrit library (Dec 15 2026): loading its 254 verses into the Quote Library (once, then only changes), the composer's verse
// and concept inserts (locked to the verse, verbatim), Monday's concept of the week, and generated Devanāgarī kept off cards. Mock only.
const { chromium } = require('./pw.cjs');
const { execSync } = require('child_process');
const O = __dirname + '/out';
const secret = require('fs').readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = e => execSync(`node ${__dirname}/cookie.mjs ${e}`, { env: { ...process.env, OPS_SECRET: secret } }).toString().trim();
const C = ck('jacob@embodiedphilosophy.com');
const get = q => JSON.parse(execSync(`curl -s -H "Cookie: ep_ops=${C}" "http://localhost:3100/api/ops/social?${q}"`).toString());
const post = b => JSON.parse(execSync(`curl -s -X POST -H "Content-Type: application/json" -H "Cookie: ep_ops=${C}" --data-binary @- http://localhost:3100/api/ops/social`, { input: JSON.stringify(b) }).toString());
let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
(async () => {
  let plan = get('view=plan');
  t('before loading: the week says the library isn’t in the Quote Library', plan.sanskrit && plan.sanskrit.total === 254 && plan.sanskrit.missing === 254, JSON.stringify(plan.sanskrit));
  t('every week the calendar can show has a concept', Object.keys(plan.concepts || {}).length === 30 && Object.values(plan.concepts).every(c => c.id && c.line && c.verse));
  const r = post({ view: 'quotes', loadSanskrit: true });
  t('loading adds all 254 verses', r.ok && r.added === 254, JSON.stringify(r));
  await new Promise(s => setTimeout(s, 1500));
  plan = get('view=plan');
  t('after loading: nothing missing or changed', plan.sanskrit.missing === 0 && plan.sanskrit.changed === 0, JSON.stringify(plan.sanskrit));
  const again = post({ view: 'quotes', loadSanskrit: true });
  t('loading again adds and changes nothing', again.ok && again.added === 0 && again.updated === 0, JSON.stringify(again));
  const q = get('view=quotes&q=v029').rows || [];
  const v029 = q.find(x => x.values.quote_id === 'V029')?.values;
  t('a verse is searchable by its id and verified', v029 && v029.verified === 'TRUE');
  t('its Devanāgarī and translation are there, avagraha and quote marks as in the library', v029 && /स्पन्दशक्तिः/.test(v029.devanagari) && /spanda-śakti/.test(v029.translation));
  const v001 = (get('view=quotes&q=v001').rows || []).find(x => x.values.quote_id === 'V001')?.values;
  t('generated Devanāgarī waits in devanagari_to_check, off the card', v001 && !v001.devanagari && /चितिः/.test(v001.devanagari_to_check || ''), v001 && JSON.stringify({ d: v001.devanagari, c: v001.devanagari_to_check }));
  const v021 = (get('view=quotes&q=v021').rows || []).find(x => x.values.quote_id === 'V021')?.values;
  t('the avagraha keeps its curly mark (’), as in the translation', v021 && v021.quote.includes('svato ’labdha'));
  const cs = get('concepts=1&q=spanda').concepts || [];
  t('concepts can be searched', cs.some(c => c.iast === 'spanda'));
  const sp = cs.find(c => c.iast === 'spanda');
  t('a concept inserts its term line and a verse, never the draft note', sp && sp.text.startsWith('spanda · स्पन्द · vibration, pulse') && !sp.text.includes(sp.note) && /^V\d{3}$/.test(sp.quote_id));

  // In the browser: Monday shows the week's concept, Create starts the post with it, saving locks the verse
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); await c.addCookies([{ name: 'ep_ops', value: C, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/ops/publish', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  t('the load banner has gone once the library is in', await p.locator('.sw-lib').count() === 0);
  // a later week so Monday is still to come
  await p.locator('button[aria-label="Later week"]').click(); await p.waitForTimeout(500);
  const mon = p.locator('.sw-day').first();
  t('Monday names the week’s concept', /(This|That) week:/.test(await mon.innerText()), (await mon.innerText()).replace(/\s+/g, ' ').slice(0, 120));
  const term = (await mon.locator('.sw-term').innerText().catch(() => '')).trim();
  await mon.locator('a:has-text("Create")').click(); await p.waitForTimeout(2000);
  const cap = await p.inputValue('#c-caption').catch(() => '');
  t('Create starts the caption with the concept and its verse', !!term && cap.startsWith(term) && cap.includes('—'), cap.slice(0, 100));
  t('the verse is locked in the composer', /Locked · quote, verbatim/.test(await p.locator('.cmp-parts').innerText().catch(() => '')));
  await p.locator('.ops-se-modal button:has-text("Insert a concept")').click(); await p.waitForTimeout(800);
  t('Insert a concept opens the concept list', await p.locator('.ops-se-ins li').count() > 0);
  await p.screenshot({ path: O + '/sanskrit-concept.png' });
  await p.keyboard.press('Escape');
  t('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
