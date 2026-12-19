// Promotion (Dec 19 2026): a step of its own, switchable per teacher. Ops arranges the pictures teachers can share into groups (a heading,
// a description and its own pictures: add, remove, reorder) and versions of wording (proposed until saved), saved for the offering's program. Fresh run.sh, then
// `source scripts/ops-test/env.sh`. Mock only.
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
  const people = (await get('/api/ops/onboarding')).people || [];
  const me = people.find(p => /map of attention|Attention as a practice/.test(p.next?.title || ''));
  t('the retreat’s lecturer is on the onboarding list', !!me, people.map(p => p.next?.title));
  const T = me.email, q = `/api/ops/onboarding?email=${encodeURIComponent(T)}`;
  // Three Promo pictures filed under the retreat
  const promo = await get('/api/ops/social?view=promo');
  const three = promo.rows.slice(0, 3);
  const bk = await post('/api/ops/social', { view: 'promo', bulk: { rows: three.map(r => ({ row: r.row, before: r.values })), changes: { program: 'Test Retreat 2027' } } });
  t('three Promo pictures are filed under the retreat', bk.ok !== false && !bk.error, bk);
  const d0 = await until(async () => { const d = await get(q); return (d.data.offerings[0].promoFound || []).length >= 3 ? d : null; });
  t('they’re found for the talk', !!d0, (await get(q)).data.offerings[0].promoFound);
  const o = d0.data.offerings[0], ids = o.promoFound.map(x => x.id);
  t('wording is proposed from the program’s name until saved', o.promoWordsSaved === null && o.promoWords.length === 3 && o.promoWords.every(w => /Test Retreat 2027/.test(w.text)), o.promoWords);
  t('nothing saved yet: one group of them, no heading', o.promoSets === null && o.promoGroups.length === 1 && o.promoGroups[0].items.length === ids.length && !o.promoGroups[0].title, o.promoGroups);

  // Two groups: a heading and description each, one picture dropped
  const sets = [{ title: 'Countdown posts', text: 'One a day from five days before.', ids: [ids[1], ids[0]] }, { title: 'For your newsletter', text: 'A wide one for the top of an email.', ids: [ids[2]] }];
  const words = [{ label: 'Instagram caption', text: 'Join me for the retreat. Link in bio.' }, { label: 'Newsletter', text: 'A longer note for my readers.' }];
  const s = await post('/api/ops/onboarding', { action: 'promo', email: T, offering: o.key, sets, words, before: '' });
  t('saved for the whole program', s.ok && /3 pictures in 2 groups and 2 versions of wording/.test(s.message), s);
  const d1 = await until(async () => { const d = await get(q); return d.data.offerings[0].promoSets ? d : null; });
  const g = d1?.data.offerings[0].promoGroups || [];
  t('the groups come back in order, with their words and pictures', g.length === 2 && g[0].title === 'Countdown posts' && g[0].text === sets[0].text && g[0].items.map(x => x.id).join() === `${ids[1]},${ids[0]}` && g[1].items[0].id === ids[2], g);
  t('the saved wording replaces the proposed', d1.data.offerings[0].promoWords.map(w => w.label).join() === 'Instagram caption,Newsletter', d1.data.offerings[0].promoWords);
  const stale = await post('/api/ops/onboarding', { action: 'promo', email: T, offering: o.key, sets: [], before: '' });
  t('a save over someone else’s change is refused', stale.status === 409 || /changed/i.test(stale.error || ''), stale);

  // The teacher's Teaching space shows the groups
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1280, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.ob-rail', { timeout: 60000 });
  await p.locator('.ob-step', { has: p.locator('b', { hasText: /^Promotion$/ }) }).click(); await wait(800);
  t('Promotion is its own step, on, with a count', /2 versions of wording/.test(await p.locator('.ob-panel-head').innerText()), await p.locator('.ob-panel-head').innerText());
  const ed = p.locator('.ob-promoset');
  t('the studio shows the group editor', await ed.count() === 1 && await ed.locator('.ob-pgroup').count() === 4 && await ed.locator('.ob-pgroup input').first().inputValue() === 'Countdown posts');
  // Remove a picture, add it back from the candidates, and a third group; Undo returns to what's saved
  await ed.locator('.ob-pgroup').first().locator('li > button').first().click();
  t('removing a picture makes it a change to save', await ed.locator('.ob-pgroup').first().locator('.ob-pthumbs li').count() === 1 && await ed.getByRole('button', { name: /Save for all of/ }).isEnabled());
  await ed.locator('.ob-pgroup').first().getByRole('button', { name: 'Add pictures' }).click();
  t('adding offers the pictures not yet in the group', await ed.locator('.ob-pgroup').first().locator('.ob-padd').count() === 2);
  await ed.getByRole('button', { name: '+ Add a group' }).click();
  t('a new group opens, ready for pictures', await ed.locator('.ob-pgroup').count() === 5);
  await ed.getByRole('button', { name: '+ Add a version' }).click();
  t('and a new version of wording', await ed.locator('.ob-pgroup').count() === 6);
  await ed.getByRole('button', { name: 'Undo' }).click();
  t('Undo goes back to what’s saved', await ed.locator('.ob-pgroup').count() === 4 && await ed.locator('.ob-pgroup').first().locator('.ob-pthumbs li').count() === 2);
  await ed.screenshot({ path: O + '/promo-groups-editor.png' });
  // Phone width
  await p.setViewportSize({ width: 390, height: 900 }); await wait(500);
  t('no sideways scroll at phone width', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await p.locator('.ob-promoset').screenshot({ path: O + '/promo-groups-phone.png' });
  // The teacher's view: the editor's preview of the Promotion step
  await p.setViewportSize({ width: 1280, height: 1000 });
  await p.locator('.ob-panel-head').getByRole('button', { name: 'See it in the preview' }).click(); await wait(1500);
  const txt = await p.locator('.t-wrap').innerText();
  t('the teacher sees the groups, their words and the wording to copy', /Help spread the word/.test(txt) && /Countdown posts/.test(txt) && /One a day from five days before/.test(txt) && /For your newsletter/.test(txt) && /Instagram caption/.test(txt) && /Link in bio/.test(txt), txt.slice(0, 800));
  t('each version has a Copy button', await p.locator('.t-words button', { hasText: 'Copy' }).count() === 2);
  await p.locator('.t-wrap').screenshot({ path: O + '/promo-groups-teacher.png' });
  // Left out for this teacher: gone from their onboarding, the program's set-up kept
  const off = await post('/api/ops/onboarding', { action: 'skip', email: T, name: 'Sam Speaker', skip: ['promote'] });
  t('Promotion can be left out for this teacher', off.ok, off);
  const d2 = await until(async () => { const d = await get(q); return (d.data.skip || []).includes('promote') ? d : null; });
  t('it’s left out, and the program keeps its pictures and wording', !!d2 && d2.data.offerings[0].promoWordsSaved?.length === 2, d2?.data.skip);
  await post('/api/ops/onboarding', { action: 'skip', email: T, name: 'Sam Speaker', skip: [] });
  t('no page errors', !errs.length, errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
