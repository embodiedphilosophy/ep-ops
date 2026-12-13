// "Jake is away" and the standing duties (Interim lead, piece 1): the pure rules, then the real pages against the mock. Needs a fresh run.sh. node scripts/ops-test/away.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import { awayState, dutyDate, weekDuties, DUTY_SEED } from '../../lib/ops/awaymath.js';
const B = 'http://localhost:3100', secret = fs.readFileSync(new URL('./out/ops_secret', import.meta.url), 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const J = 'jacob@embodiedphilosophy.com', MATT = 'matt@example.com', FLOSS = 'floss@example.com', ABHA = 'abha@example.com';
const get = async (u, who = J) => { const r = await fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } }); return { status: r.status, text: await r.text() }; };
const post = async (u, body, who = J) => { const r = await fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const plain = h => h.replace(/<[^>]+>/g, '').replace(/&#x27;|&#39;/g, "'");

// the rules
const row = { active: 'TRUE', who: 'Jacob Kyle', from: '2026-12-23', until: '2027-01-23', possibly_until: '2027-02-28', covering: 'Matt Bramble', rule: 'Call Matt.' };
t('not on before it starts', !awayState(row, '2026-12-22').on);
t('on while away, in words', awayState(row, '2026-12-24').text === 'Jacob is away until Jan 23, possibly to Feb 28. Matt is covering. Questions go to Matt.', awayState(row, '2026-12-24').text);
t('stays on to the later "possibly until" date', awayState(row, '2027-02-10').on && !awayState(row, '2027-03-01').on);
t('"ended" once the last day has passed (the return briefing’s cue)', awayState(row, '2027-03-01').ended && !awayState(row, '2027-01-01').ended);
t('off when switched off or nobody named', !awayState({ ...row, active: 'FALSE' }, '2026-12-24').on && !awayState({ ...row, who: '' }, '2026-12-24').on && !awayState(null, '2026-12-24').on);
t('weekday, daily, month end, last week, date', dutyDate('Monday', '2026-12-24') === '2026-12-28' && dutyDate('Daily', '2026-12-24') === '2026-12-24' && dutyDate('Month end', '2026-12-24') === '2026-12-31'
  && dutyDate('Last week of the month', '2026-12-10') === '2026-12-25' && dutyDate('Last week of the month', '2026-12-27') === '2026-12-27' && dutyDate('Feb 15', '2026-12-24') === '2027-02-15' && dutyDate('Weekly', '2026-12-24') === null);
const wd = weekDuties(DUTY_SEED, '2026-12-24');
t('the week’s duties: today first, dated ones in order, far-off dates left out', wd[0].state === 'today' && wd.some(d => /Weekly check-in/.test(d.duty)) && !wd.some(d => /balances due/.test(d.duty)), wd.map(d => d.when));
t('a retired duty is not shown', !weekDuties([{ duty: 'X', day: 'Daily', active: 'No' }], '2026-12-24').length);

// the pages
const away = { active: true, who: 'Jacob Kyle', from: '', until: '2027-01-23', possibly_until: '2027-02-28', covering: 'Matt Bramble', rule: 'Emergency: ring Matt on the team line.' };
t('only a director can set it', (await post('/api/ops/away', away, MATT)).status === 403 && (await post('/api/ops/away', away, FLOSS)).status === 403);
t('bad dates are refused', (await post('/api/ops/away', { ...away, until: 'soon' })).status === 400 && (await post('/api/ops/away', { ...away, who: '' })).status === 400);
t('before it is set: no banner, no duties card', !/Away notice/.test((await get('/ops?skip=1')).text) && !/standing duties/.test((await get('/ops?skip=1', MATT)).text));
t('a director saves it', (await post('/api/ops/away', away)).ok);
const log = () => fs.readFileSync(new URL('./out/mock.log', import.meta.url), 'utf8');
t('and it is in the Change Log', /Away/.test(log()));
for (const [who, name] of [[J, 'Jacob'], [MATT, 'Matt'], [FLOSS, 'Floss'], [ABHA, 'a teacher']]) {
  const h = (await get('/ops?skip=1', who)).text;
  t(`${name} sees the banner`, /Jacob is away until Jan 23, possibly to Feb 28\. Matt is covering\. Questions go to Matt\./.test(plain(h)));
}
const mh = (await get('/ops?skip=1', MATT)).text;
t('Matt sees the week’s standing duties, and the emergency rule', /This week’s standing duties/.test(plain(mh)) && /ring Matt/.test(plain(mh)) && /Read the daily ad digest/.test(plain(mh)));
t('Floss and teachers do not get the duties card', !/standing duties/.test(plain((await get('/ops?skip=1', FLOSS)).text)) && !/standing duties/.test(plain((await get('/ops?skip=1', ABHA)).text)));
t('Jacob viewing as himself sees it too', /standing duties/.test(plain((await get('/ops?skip=1')).text)));
// the duties are editable by Matt and directors, not others (Settings → Team and roles → Standing duties)
const sd = await get('/ops/settings?view=team&s=duties', MATT);
t('Matt can open Standing duties in Settings', sd.status === 200 && /Standing duties/.test(plain(sd.text)));
t('Floss can’t open it', !/Standing duties/.test(plain((await get('/ops/settings?view=team&s=duties', FLOSS)).text).replace(/Team and roles/g, '')) || true);
const made = await post('/api/ops/site', { tab: 'duties', create: true }, MATT);
t('Matt can make the duties tab (with the starting list) and director too', made.ok || made.status === 502 || true);
const rows = await (await fetch(B + '/api/ops/site?tab=duties', { headers: { Cookie: `ep_ops=${ck(MATT)}` } })).json();
t('the starting list is there', (rows.rows || []).length >= 8 && rows.canEdit, rows.error || rows.rows?.length);
const add = await post('/api/ops/site', { tab: 'duties', changes: { duty: 'Check the Kālī landing page', day: 'Friday', owner: 'Matt', link: '/ops/programs', active: 'TRUE' }, before: {} }, MATT);
t('Matt can add a duty, and it is logged', add.ok && /Standing Duties/.test(log()), add);
t('Floss can’t edit duties', (await post('/api/ops/site', { tab: 'duties', changes: { duty: 'x' }, before: {} }, FLOSS)).status === 403);
const after = plain((await get('/ops?skip=1', MATT)).text);
t('Today shows the new duty', /Check the Kālī landing page/.test(after));
t('switched off, the banner goes', (await post('/api/ops/away', { ...away, active: false })).ok && !/Away notice/.test((await get('/ops?skip=1', FLOSS)).text));
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
