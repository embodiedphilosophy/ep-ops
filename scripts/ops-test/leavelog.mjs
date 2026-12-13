// The leave log and return briefing (Interim lead, piece 3): the pure rules, then the pages and API against the mock, and the
// "Waiting for Jake" lines on Today only once the away setting is over. Needs a fresh run.sh. node scripts/ops-test/leavelog.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import { briefing, mayClose, mayEdit, parseCost, toEntry } from '../../lib/ops/leavemath.js';
const B = 'http://localhost:3100', secret = fs.readFileSync(new URL('./out/ops_secret', import.meta.url), 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const J = 'jacob@embodiedphilosophy.com', MATT = 'matt@example.com', FLOSS = 'floss@example.com', IRENE = 'irene@example.com', ABHA = 'abha@example.com';
const get = async (u, who = J) => { const r = await fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } }); return { status: r.status, text: await r.text() }; };
const post = async (url, body, who = J) => { const r = await fetch(B + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const ll = (body, who) => post('/api/ops/leavelog', body, who);
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const plain = h => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const log = () => fs.readFileSync(new URL('./out/mock.log', import.meta.url), 'utf8');

// the rules
const E = [
  { id: 'a', kind: 'Decision', what: 'Moved the Kali week 2 session', area: 'Programs', who: 'Matt', when: '2026-12-28', cost: '', status: 'Done' },
  { id: 'b', kind: 'Decision', what: 'Refunded a double charge', area: 'Money', who: 'Irene', when: '2026-12-30', cost: '$45.50', status: 'Done' },
  { id: 'c', kind: 'Issue', what: 'Zoom link missing', area: 'Tech', who: 'Floss', when: '2027-01-05', status: 'Open' },
  { id: 'd', kind: 'Issue', what: 'Old issue', area: 'Tech', when: '2027-01-02', status: 'Done' },
  { id: 'e', kind: 'Waiting for Jake', what: 'New teacher fee', area: 'Faculty', who: 'Floss', when: '2027-01-10', status: 'Open' },
  { id: 'f', kind: 'Waiting for Jake', what: 'Ad budget cap', area: 'Ads', who: 'Matt', when: '2026-12-29', cost: '100', status: 'Open' },
  { id: 'g', kind: 'Waiting for Jake', what: 'Settled', area: 'Other', when: '2026-12-31', status: 'Done' },
].map(toEntry);
const br = briefing(E, '2027-01-23');
t('decisions are grouped by area, in the usual area order', br.decisions.map(g => g.area).join() === 'Programs,Money');
t('only open issues are listed, and the solved ones are counted', br.issues.map(e => e.id).join() === 'c' && br.solved === 1);
t('waiting for Jake: open only, oldest first, with days waiting', br.waiting.map(e => e.id).join() === 'f,e' && br.waiting[0].days === 25, br.waiting.map(e => [e.id, e.days]));
t('money spent adds up the costs', br.total === 145.5 && br.spent.length === 2, br.total);
t('the plain text has every part', /DECISIONS MADE/.test(br.text) && /Programs:/.test(br.text) && /OPEN ISSUES/.test(br.text) && /WAITING FOR YOU \(oldest first\)/.test(br.text) && /MONEY SPENT: \$145.50/.test(br.text) && /Ad budget cap/.test(br.text), br.text);
t('costs read from "$45.50" and ignore nonsense', parseCost('$45.50') === 45.5 && parseCost('abc') === 0 && parseCost('-5') === 0);
t('who may change what', mayEdit(E[0], { lead: true }) && !mayEdit(E[0], { lead: false, name: 'Matt' }) && mayClose(E[0], { lead: false, name: 'Matt' }) && !mayClose(E[0], { lead: false, name: 'Zed' }) && mayClose(E[0], { lead: true, name: 'Zed' }));

// the pages
t('an empty log says so; the briefing is for Matt and directors', /Nothing here yet/.test(plain((await get('/ops/handbook/log', FLOSS)).text)) && /Return briefing/.test(plain((await get('/ops/handbook/log', MATT)).text)) && !/Return briefing/.test(plain((await get('/ops/handbook/log', FLOSS)).text)));
t('a teacher is sent away', (await get('/ops/handbook/log', ABHA)).status === 307 && (await ll({ action: 'add', entry: { what: 'x' } }, ABHA)).status === 403);
t('an entry needs words and a real date', (await ll({ action: 'add', entry: { what: ' ' } }, FLOSS)).status === 400 && (await ll({ action: 'add', entry: { what: 'x', when: 'soon' } }, FLOSS)).status === 400);
const f1 = await ll({ action: 'add', entry: { kind: 'Waiting for Jake', area: 'Faculty', what: 'Approve the new teacher fee', detail: 'Quote is in the Teachers sheet.', cost: '999', when: '2026-12-20' } }, FLOSS);
t('Floss adds an entry', f1.status === 200 && f1.id, f1);
const m1 = await ll({ action: 'add', entry: { kind: 'Decision', area: 'Programs', what: 'Moved the Kali session to Thursday', who: 'Matt Bramble', cost: '$60', when: '2026-12-28' } }, MATT);
const m2 = await ll({ action: 'add', entry: { kind: 'Issue', area: 'Tech', what: 'Zoom link missing for Open Session', when: '2026-12-29' } }, MATT);
t('Matt adds entries, with a cost', m1.status === 200 && m2.status === 200);
t('it is in the Change Log', /Leave Log/.test(log()));
const fl = plain((await get('/ops/handbook/log?status=all', FLOSS)).text);
t('Floss sees the entries but not the costs', /Approve the new teacher fee/.test(fl) && /Moved the Kali session/.test(fl) && !/\$999|\$60/.test(fl), fl.slice(0, 400));
t('filters: open, kind', /Zoom link missing/.test(plain((await get('/ops/handbook/log?kind=Issue', FLOSS)).text)) && !/Moved the Kali/.test(plain((await get('/ops/handbook/log?kind=Issue', FLOSS)).text)));
t('Floss can’t edit, and can’t close Matt’s entry', (await ll({ action: 'edit', id: f1.id, entry: { what: 'changed' } }, FLOSS)).status === 403 && (await ll({ action: 'close', id: m2.id }, FLOSS)).status === 403);
const ml = plain((await get('/ops/handbook/log?status=all', MATT)).text);
t('Matt sees costs', /\$60/.test(ml) && !/\$999/.test(ml), ml.slice(0, 300));
t('Floss closes her own entry; it leaves the open list and shows under Done', (await ll({ action: 'close', id: f1.id }, FLOSS)).status === 200 && !/Approve the new teacher fee/.test(plain((await get('/ops/handbook/log', FLOSS)).text)) && /Approve the new teacher fee/.test(plain((await get('/ops/handbook/log?status=Done', FLOSS)).text)) && /done by Floss/.test(plain((await get('/ops/handbook/log?status=Done', FLOSS)).text)));
t('and reopens it', (await ll({ action: 'reopen', id: f1.id }, FLOSS)).status === 200 && /Approve the new teacher fee/.test(plain((await get('/ops/handbook/log', FLOSS)).text)));
t('Matt edits an entry (and the cost sticks); the edit is logged', (await ll({ action: 'edit', id: m2.id, entry: { kind: 'Issue', area: 'Tech', what: 'Zoom link missing for Open Session 3', when: '2026-12-29', cost: '12' } }, MATT)).status === 200 && /Open Session 3/.test(plain((await get('/ops/handbook/log', MATT)).text)) && /Open Session 3/.test(log()));
t('an unknown entry is a 404', (await ll({ action: 'close', id: 'nope' }, MATT)).status === 404);
const bp = plain((await get('/ops/handbook/log?tab=briefing', MATT)).text);
t('the return briefing shows decisions, issues, waiting, money, and a Copy button', /Decisions made/.test(bp) && /Moved the Kali session to Thursday/.test(bp) && /Open issues/.test(bp) && /Zoom link missing/.test(bp) && /Approve the new teacher fee/.test(bp) && /Money spent: \$72/.test(bp) && /Copy as text/.test(bp), bp.slice(0, 600));
t('the briefing is not shown to Floss', !/Money spent/.test(plain((await get('/ops/handbook/log?tab=briefing', FLOSS)).text)));
t('the Handbook links to the log', /href="\/ops\/handbook\/log"/.test((await get('/ops/handbook', FLOSS)).text));

// Today: Waiting for Jake shows only after the away setting is over
const todayJ = async () => plain((await get('/ops?skip=1', J)).text);
const away = { active: true, who: 'Jacob Kyle', from: '', until: '2026-12-30', possibly_until: '', covering: 'Matt Bramble', rule: '' };
t('while Jake is away it is not in his Waiting on your yes', (await post('/api/ops/away', away)).status === 200 && !/Approve the new teacher fee/.test(await todayJ()));
t('Matt’s Today never shows it either', !/Approve the new teacher fee/.test(plain((await get('/ops?skip=1', MATT)).text)));
t('once the away dates are past, it joins the list for Jake, with its kind', (await post('/api/ops/away', { ...away, from: '2026-01-01', until: '2026-12-01' })).status === 200 && /Approve the new teacher fee/.test(await todayJ()) && /Waiting for Jake/.test(await todayJ()));
t('not for Matt even then (directors only)', !/Approve the new teacher fee/.test(plain((await get('/ops?skip=1', MATT)).text)));
t('closed ones leave the list', (await ll({ action: 'close', id: f1.id }, J)).status === 200 && !/Approve the new teacher fee/.test(await todayJ()));
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
