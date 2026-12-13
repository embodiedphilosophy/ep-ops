// The weekly health check (Interim lead, piece 4): every check green and red on made-up facts, then the card on Today and the Handbook page against the mock,
// and that a second Today load makes no new sheet reads for it. Needs a fresh run.sh. node scripts/ops-test/health.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import { gradeScaffolding, gradeTeacherReminders, gradeHourEmails, gradeReplays, gradeAdsSafetyNet, gradeAdAgent, gradeSupport, worst, CHECKS } from '../../lib/ops/healthmath.js';
const B = 'http://localhost:3100', M = 'http://localhost:4555', secret = fs.readFileSync(new URL('./out/ops_secret', import.meta.url), 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const J = 'jacob@embodiedphilosophy.com', MATT = 'matt@example.com', FLOSS = 'floss@example.com';
const get = async (u, who = J) => { const r = await fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } }); return { status: r.status, text: await r.text() }; };
const reads = async reset => (await fetch(`${M}/__reads${reset ? '?reset=1' : ''}`)).json();
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const plain = h => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const lv = r => r.level;

// 1. Scaffolding (today Fri 2026-12-18 → the Sunday is 2026-12-20, two days off)
const S = { today: '2026-12-18', sunday: '2026-12-20' };
t('scaffolding green: scheduled in Kit', lv(gradeScaffolding({ ...S, issue: { status: 'In Kit' }, kit: { state: 'scheduled', send_at: '2026-12-20T12:00:00Z' } })) === 'ok');
t('scaffolding green: already sent; not due until Thursday', lv(gradeScaffolding({ ...S, issue: { status: 'Sent' }, kit: null })) === 'ok' && lv(gradeScaffolding({ today: '2026-12-14', sunday: '2026-12-20', issue: null, kit: null })) === 'ok');
t('scaffolding amber: a Kit draft, not scheduled, with days to go; issue not made on Thursday', lv(gradeScaffolding({ today: '2026-12-16', sunday: '2026-12-20', issue: {}, kit: { state: 'draft' } })) === 'warn' && lv(gradeScaffolding({ today: '2026-12-17', sunday: '2026-12-20', issue: null, kit: null })) === 'warn');
t('scaffolding red: not scheduled and it goes out in two days; no broadcast on Saturday', lv(gradeScaffolding({ ...S, issue: {}, kit: { state: 'draft' } })) === 'bad' && lv(gradeScaffolding({ today: '2026-12-19', sunday: '2026-12-20', issue: null, kit: null })) === 'bad');
t('scaffolding grey: Kit unreadable', lv(gradeScaffolding({ ...S, issue: {}, kit: 'unreadable' })) === 'unknown');
// 2. Teacher reminders
t('reminders green / red / grey', lv(gradeTeacherReminders({ checked: true, sent: 6 })) === 'ok' && lv(gradeTeacherReminders({ checked: true, failed: 1, missed: 2 })) === 'bad' && /3 teacher reminders/.test(gradeTeacherReminders({ checked: true, failed: 1, missed: 2 }).line) && lv(gradeTeacherReminders({ checked: false })) === 'unknown');
// 3. One-hour emails
const hs = (state, date = '2026-12-22', why = '') => ({ date, title: 'x', state, why });
t('hour emails green: all scheduled; none needed', lv(gradeHourEmails({ today: '2026-12-18', sessions: [hs('scheduled'), hs('sent'), hs('norule')] })) === 'ok' && lv(gradeHourEmails({ today: '2026-12-18', sessions: [] })) === 'ok');
t('hour emails amber: one missing, days away (with why)', lv(gradeHourEmails({ today: '2026-12-18', sessions: [hs('missing'), hs('blocked', '2026-12-23', 'No Zoom link for this session yet.')] })) === 'warn' && /No Zoom link/.test(gradeHourEmails({ today: '2026-12-18', sessions: [hs('blocked', '2026-12-23', 'No Zoom link for this session yet.')] }).line));
t('hour emails red: one missing within two days', lv(gradeHourEmails({ today: '2026-12-18', sessions: [hs('draft', '2026-12-19')] })) === 'bad');
t('hour emails grey: Kit down', lv(gradeHourEmails({ today: '2026-12-18', sessions: [], kitError: 'x' })) === 'unknown');
// 4. Replays
t('replays green / red / grey', lv(gradeReplays({ late: 0, coming: 2 })) === 'ok' && lv(gradeReplays({ late: 2 })) === 'bad' && /2 replays are more than 24 hours late/.test(gradeReplays({ late: 2 }).line) && lv(gradeReplays({ error: 'x' })) === 'unknown');
// 5. Ad safety net
const now = Date.parse('2026-12-18T15:00:00Z'), ago = h => new Date(now - h * 3600e3).toISOString();
t('safety net green: checked an hour ago', lv(gradeAdsSafetyNet({ state: { last_ok_at: ago(1) }, now })) === 'ok');
t('safety net amber: 4 hours, or the last read failed', lv(gradeAdsSafetyNet({ state: { last_ok_at: ago(4) }, now })) === 'warn' && lv(gradeAdsSafetyNet({ state: { last_ok_at: ago(1), last_error: 'no answer' }, now })) === 'warn');
t('safety net red: nothing for 8 hours; never completed', lv(gradeAdsSafetyNet({ state: { last_ok_at: ago(8) }, now })) === 'bad' && lv(gradeAdsSafetyNet({ state: { last_run_at: ago(1) }, now })) === 'bad');
t('safety net grey: no state', lv(gradeAdsSafetyNet({ state: null, now })) === 'unknown');
// 6. Ad Agent
const rows = days => days.map(d => ({ day: d, by: 'agent' }));
t('ad agent green: changed today; quiet but recent', lv(gradeAdAgent({ rows: rows(['2026-12-18', '2026-12-18']), today: '2026-12-18' })) === 'ok' && /2 changes today/.test(gradeAdAgent({ rows: rows(['2026-12-18', '2026-12-18']), today: '2026-12-18' }).line) && lv(gradeAdAgent({ rows: rows(['2026-12-16']), today: '2026-12-18' })) === 'ok');
t('ad agent amber: a week quiet; an empty log', lv(gradeAdAgent({ rows: rows(['2026-12-11']), today: '2026-12-18' })) === 'warn' && lv(gradeAdAgent({ rows: [], today: '2026-12-18' })) === 'warn');
t('ad agent red: silent for two weeks. A person’s own change does not count', lv(gradeAdAgent({ rows: rows(['2026-12-01']), today: '2026-12-18' })) === 'bad' && lv(gradeAdAgent({ rows: [{ day: '2026-12-18', by: 'person' }, { day: '2026-12-01', by: 'agent' }], today: '2026-12-18' })) === 'bad');
t('ad agent grey: log unreadable', lv(gradeAdAgent({ rows: null, today: '2026-12-18' })) === 'unknown');
// 7. Support
t('support green: nobody; a few, recent', lv(gradeSupport({ n: 0, now })) === 'ok' && lv(gradeSupport({ n: 3, oldest: ago(5), now })) === 'ok');
t('support amber: 30 hours; red: 3 days', lv(gradeSupport({ n: 2, oldest: ago(30), now })) === 'warn' && lv(gradeSupport({ n: 2, oldest: ago(72), now })) === 'bad' && /3 days/.test(gradeSupport({ n: 2, oldest: ago(72), now }).line));
t('support grey: not connected; didn’t answer in time', lv(gradeSupport({ state: 'off' })) === 'unknown' && lv(gradeSupport({ state: 'down' })) === 'unknown');
t('the worst line sets the card; all grey is grey', worst([{ level: 'ok' }, { level: 'warn' }]) === 'warn' && worst([{ level: 'warn' }, { level: 'bad' }]) === 'bad' && worst([{ level: 'unknown' }, { level: 'unknown' }]) === 'unknown' && worst([{ level: 'ok' }, { level: 'unknown' }]) === 'ok');
t('seven checks, each with a place to fix it', CHECKS.length === 7 && CHECKS.every(c => c.fix.startsWith('/ops/') && c.fixLabel && c.help));

// the pages
await reads(true);
const first = plain((await get('/ops?skip=1', MATT)).text), cold = await reads(true);
t('Matt sees Health this week on Today, with all seven lines and "Checked at"', /Health this week/.test(first) && CHECKS.every(c => first.includes(c.name)) && /Checked at \d{1,2}:\d{2} ET/.test(first), first.slice(first.indexOf('Health this week'), first.indexOf('Health this week') + 400));
t('the first load made the checks’ reads (cold)', cold.reads.some(r => /Agent Log/.test(r)), cold.reads.slice(0, 8));
const second = plain((await get('/ops?skip=1', J)).text), warm = await reads(true);
t('Jacob sees it too, and a second load adds none of the checks’ reads', /Health this week/.test(second) && !warm.reads.some(r => /Agent Log|Weekly Scaffolding/.test(r)), warm.reads);
t('Floss does not get the card', !/Health this week/.test(plain((await get('/ops?skip=1', FLOSS)).text)));
t('a red line (late replays on the mock) points to the fix and to the Handbook; a green line has neither', /more than 24 hours late\. Open recordings What to do/.test(first) && !/isn’t due yet: Ops makes it on Thursday\. (Open|What)/.test(first), first.slice(first.indexOf('Replays'), first.indexOf('Replays') + 200));
t('a line that could not be checked is grey with the fix link but no "What to do"', /past week couldn’t be checked\. See what didn’t send One-hour/.test(first));
t('the Handbook link searches for the words until the break-fix pages are named', /href="\/ops\/handbook\?q=/.test((await get('/ops?skip=1', MATT)).text));
const hb = await get('/ops/handbook/health', MATT);
t('the Handbook has a "Health this week" page for Matt and directors', hb.status === 200 && /Health this week/.test(plain(hb.text)) && /Checked at/.test(plain(hb.text)) && /href="\/ops\/handbook\/health"/.test((await get('/ops/handbook', J)).text));
t('not for Floss', (await get('/ops/handbook/health', FLOSS)).status === 404 && !/href="\/ops\/handbook\/health"/.test((await get('/ops/handbook', FLOSS)).text));
const post = async who => (await fetch(B + '/api/ops/health', { method: 'POST', headers: { Cookie: `ep_ops=${ck(who)}` } })).status;
t('Check again works for Matt, not for Floss', (await post(MATT)) === 200 && (await post(FLOSS)) === 403);
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
