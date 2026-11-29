// The ad safety net when its database can't be used (lib/ops/adsdb.js dbProbe / dbReason / the test-only ADS_TEST_DB_FAIL, lib/ops/adsoutage.js), in node, against the Meta mock (:4556,
// the "whole ad account" worlds), the Twilio mock (:4557) and an email recorder. `source env.sh`, run.sh running. Nothing real: the database is PGlite (made to fail), numbers are made up.
//   - the failure switch is inert without ADS_TEST_DB=pglite (it can never act on a real database); each failure is classified and worded plainly, without keys or addresses
//   - the outage run still reads Meta (reads only) with the built-in thresholds and finds the Meta-only problems (past end time, return, spike); no pacing, no real-sales check
//   - the time bucket: New York 7, 13 and 19 o'clock in the first half hour (summer and winter); a manual run, a preview and an unready mail key send nothing
//   - recipients: directors from the Team tab and ADS_ALERT_FALLBACK_EMAIL (deduplicated, bad addresses dropped); the email says what was asked, names the problem, holds no phone number
//   - Twilio sees nothing: text and WhatsApp are off in an outage
process.removeAllListeners('warning');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (process.env.META_ADS_BASE !== 'http://localhost:4556' || process.env.TWILIO_BASE !== 'http://localhost:4557') { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
const MT = 'http://localhost:4556', TW = 'http://localhost:4557';
const logs = []; for (const k of ['log', 'error', 'warn']) { const o = console[k].bind(console); console[k] = (...a) => { const t = a.map(String).join(' '); if (!/^(ok |FAIL|--)/.test(t)) logs.push(t); o(...a); }; }
const tw = async () => (await fetch(`${TW}/__log`)).json();
await fetch(`${MT}/__reset`); await fetch(`${TW}/__reset`); await fetch(`${MT}/__world?name=trouble`);
const PHONE = /\+\d[\d ()-]{8,}/;

console.log('-- the test-only failure switch can never act on a real database');
delete process.env.ADS_TEST_DB; process.env.ADS_TEST_DB_FAIL = 'quota'; delete process.env.DATABASE_URL; delete process.env.POSTGRES_URL;
const Q = await import('../../lib/ops/adsdb.js');
const noTest = await Q.dbProbe();
ck('without ADS_TEST_DB=pglite the switch is ignored: the database simply "isn’t connected"', !noTest.ok && /DATABASE_URL\) is not set/.test(noTest.reason) && !/quota/i.test(noTest.reason), noTest.reason);
process.env.ADS_TEST_DB = 'pglite';
for (const [kind, shortWant, reasonWant] of [['quota', 'a limit was reached', /limit was reached or the project is paused.*exceeded the quota/], ['auth', 'the login was turned down', /turned the login down: the password may have been changed/], ['timeout', 'no answer', /didn’t answer in time/]]) {
  process.env.ADS_TEST_DB_FAIL = kind;
  const p = await Q.dbProbe();
  ck(`${kind}: the probe says it can't be used, with a plain reason`, !p.ok && p.short === shortWant && reasonWant.test(p.reason), JSON.stringify(p));
  ck(`${kind}: no key, password or address in the reason`, !/postgres|password=|https?:/i.test(p.reason));
}
process.env.ADS_TEST_DB_FAIL = '';
const fine = await Q.dbProbe();
ck('with the switch off the test database answers', fine.ok === true);
ck('a made-up message is still scrubbed (address, long code)', !/secretsecretsecretsecretsecret|postgresql:/.test(Q.dbReason(new Error('connect postgresql://u:pw@host/db failed secretsecretsecretsecretsecret'))));

console.log('-- the clock: New York 7, 13 and 19 o’clock, first half hour');
const O = await import('../../lib/ops/adsoutage.js');
const z = s => new Date(s);
ck('winter: 13:11 ET (18:11 UTC) is a slot; 07:12 ET, 19:05 ET too', O.inOutageSlot(z('2026-12-01T18:11:00Z')) && O.inOutageSlot(z('2026-12-01T12:12:00Z')) && O.inOutageSlot(z('2026-12-02T00:05:00Z')));
ck('summer (clocks one hour earlier in UTC): 13:11 ET is 17:11 UTC and still a slot; 18:11 UTC is 14:11 ET and is not', O.inOutageSlot(z('2026-07-01T17:11:00Z')) && !O.inOutageSlot(z('2026-07-01T18:11:00Z')));
ck('not at half past, nor at other hours, nor at 20:00', !O.inOutageSlot(z('2026-12-01T18:31:00Z')) && !O.inOutageSlot(z('2026-12-01T17:11:00Z')) && !O.inOutageSlot(z('2026-12-02T01:11:00Z')) && !O.inOutageSlot(z('2026-12-01T22:00:00Z')));
const hoursOn = Array.from({ length: 24 }, (_, h) => z(`2026-12-01T${String(h).padStart(2, '0')}:11:00Z`)).filter(O.inOutageSlot).length;
ck('at the hourly :11 run, exactly three hours a day qualify', hoursOn === 3, String(hoursOn));

console.log('-- who is told');
const team = [{ name: 'Jacob Test', email: 'Director@Example.test', director: true, roles: [] }, { name: 'Dee Test', email: 'second.director@example.test', director: true, roles: [] }, { name: 'Rebecka Test', email: 'ads@example.test', roles: ['Ads'], director: false }, { name: 'No Mail', email: '', director: true }];
const r1 = O.outageRecipients(team, 'backup.ops@example.test, director@example.test , not-an-address,,');
ck('the directors on the Team tab plus the fallback list, once each, lower-cased, bad entries dropped, the Ads role not included', r1.join() === 'director@example.test,second.director@example.test,backup.ops@example.test', r1.join());
ck('with no fallback and no team, nobody', O.outageRecipients([], '').length === 0 && O.outageRecipients(undefined, undefined).length === 0);

console.log('-- the email');
const found = { read: true, urgent: [{ title: 'An ad is still running after its end time', short: '1 campaign is still running past its end time ($50 spent today).' }], other: 2, why: '' };
const m = O.outageEmail({ reason: 'the database host says a limit was reached or the project is paused (Your account or project has exceeded the quota.)', short: 'a limit was reached', found, base: 'https://ops.example.test' });
const text = m.html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&amp;#39;/g, '’').replace(/\s+/g, ' ');
ck('the subject is urgent and names the problem plainly', /^\[URGENT\] Ads safety net: can’t reach its database \(a limit was reached\), and 1 serious ad problem found$/.test(m.subject), m.subject);
ck('the words asked for: can’t reach its database (reason), text and WhatsApp are off, ceilings not being checked, check Neon', /The Ads safety net can[’']t reach its database \(the database host says a limit was reached or the project is paused \(Your account or project has exceeded the quota\.\)\)\. Until it can, alerts by text and WhatsApp are off and ad-spend ceilings are not being checked\. Check Neon \(your database host\)\./.test(text), text.slice(0, 400));
ck('it lists the serious Meta problem and says smaller ones wait', /An ad is still running after its end time/.test(text) && /still running past its end time/.test(text));
ck('it has a link to the Safety net page and no phone number', /ops\.example\.test\/ops\/ads\?view=safety/.test(m.html) && !PHONE.test(m.html));
const calm = O.outageEmail({ reason: 'x', short: 'no answer', found: { read: true, urgent: [], other: 0, why: '' }, base: '' });
ck('with nothing serious found the email says so (and the subject has no "found")', /found nothing serious/.test(calm.html) && !/found/.test(calm.subject), calm.subject);
const blind = O.outageEmail({ reason: 'x', short: 'no answer', found: { read: false, urgent: [], other: 0, why: 'Meta couldn’t be read either (a refusal).' }, base: '' });
ck('if Meta can’t be read either, it says that', /couldn’t be read either/.test(blind.html));

console.log('-- the run (Meta trouble account; the database cannot be used)');
Object.assign(process.env, { META_ADS_TOKEN: 'mock-ads-token-for-the-safety-test', META_AD_ACCOUNT_ID: 'act_MOCK1', META_PIXEL_ID: 'PIX1', META_PAGE_ID: 'PAGE1' });
Object.assign(process.env, { TWILIO_ACCOUNT_SID: 'ACmocktwilioaccount0000000000000000', TWILIO_AUTH_TOKEN: 'mock-twilio-token-not-real', TWILIO_SMS_FROM: '+15005550006', TWILIO_WHATSAPP_FROM: '+14155238886' });
process.env.ADS_ALERT_FALLBACK_EMAIL = 'backup.ops@example.test, director@example.test , not-an-address';
const sent = []; const mail = { sendEmail: async x => { sent.push(x); return {}; }, emailReady: () => true };
const reason = 'the database host says a limit was reached or the project is paused (Your account or project has exceeded the quota.)';
const base = { reason, short: 'a limit was reached', team, base: 'https://ops.example.test', ...mail };
const IN = z('2026-12-01T18:11:00Z');
await fetch(`${MT}/__log?reset=1`);
const prev = await O.runOutage({ ...base, now: IN, send: true, due: true, preview: true });
ck('a preview says what it would do and sends nothing', prev.db === false && prev.reason === reason && prev.outage.will_send === false && sent.length === 0 && /preview/.test(prev.outage.note));
const hand = await O.runOutage({ ...base, now: IN, send: false, due: true });
ck('a run by hand sends nothing (and says how to)', hand.outage.sent === 0 && sent.length === 0 && /outage=send/.test(hand.outage.note));
const off = await O.runOutage({ ...base, now: z('2026-12-01T17:11:00Z'), send: true, due: false });
ck('a cron run outside the time slot sends nothing', off.outage.sent === 0 && sent.length === 0 && /times an outage email goes out/.test(off.outage.note));
const real = await O.runOutage({ ...base, now: IN, send: true, due: true });
ck('in the slot, from the cron: one email to each of the three people (two directors and the fallback address)', real.outage.sent === 3 && sent.length === 3 && sent.map(x => x.to).sort().join() === 'backup.ops@example.test,director@example.test,second.director@example.test', sent.map(x => x.to).join());
ck('the answer says db:false with the plain reason', real.db === false && real.reason === reason);
ck('the Meta-only problems were found: past its end time, a low return and a spike (all urgent in the built-in thresholds)', ['still running after', 'bringing back less', 'spending far more'].every(w => real.outage.serious.some(t => new RegExp(w, 'i').test(t))), JSON.stringify(real.outage.serious));
ck('the pacing and real-sales checks are named as skipped', real.outage.skippedChecks.includes('spending ceilings') && real.outage.skippedChecks.includes('text and WhatsApp'));
ck('every email is the same plain note: subject names the problem and the serious count', sent.every(x => /^\[URGENT\] Ads safety net: can’t reach its database \(a limit was reached\), and \d serious ad problems? found$/.test(x.subject)));
ck('no phone number in any email, and the Twilio mock saw nothing (text and WhatsApp are off)', sent.every(x => !PHONE.test(x.html + x.subject)) && (await tw()).total === 0);
const log = await (await fetch(`${MT}/__log`)).json();
ck('Meta saw only reads (never a write) and the key never in an address', log.requests.length > 0 && log.requests.every(r => !r.write && r.method === 'GET' && !r.tokenInUrl));
const saved = process.env.ADS_ALERT_FALLBACK_EMAIL; delete process.env.ADS_ALERT_FALLBACK_EMAIL;
const nobody = await O.runOutage({ ...base, team: [], now: IN, send: true, due: true, sendEmail: async () => { throw new Error('should not send'); } });
process.env.ADS_ALERT_FALLBACK_EMAIL = saved;
ck('nobody to tell: it says so instead of failing', nobody.outage.sent === 0 && /nobody to tell/.test(nobody.outage.note), nobody.outage.note);
const nomail = await O.runOutage({ ...base, now: IN, send: true, due: true, emailReady: () => false });
ck('no mail key: it says so', nomail.outage.sent === 0 && /no mail key/.test(nomail.outage.note));
const failing = await O.runOutage({ ...base, now: IN, send: true, due: true, sendEmail: async () => { throw new Error('mail refused'); } });
ck('one email failing is counted, never thrown', failing.outage.sent === 0 && failing.outage.failed === 3);
for (const k of ['META_ADS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PIXEL_ID', 'META_PAGE_ID']) delete process.env[k];
const nometa = await O.runOutage({ ...base, now: IN, send: true, due: true });
ck('with no Meta key at all (Ads not set up here) nothing is emailed', nometa.outage.sent === 0 && /isn’t connected to Meta/.test(nometa.outage.note) && nometa.outage.metaRead === false);
ck('no console line holds a phone number or a key', !PHONE.test(logs.join('\n')) && !/mock-twilio-token|mock-ads-token/.test(logs.join('\n')));
console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
