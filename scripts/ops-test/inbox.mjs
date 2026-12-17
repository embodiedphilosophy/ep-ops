// Teachers phase 4: the invitation inbox (conversations, replies, private notes, folders), against the mock. Nothing real is touched; mail goes to the mock recorder only
// when the app runs with MOCK_RESEND=1. Needs a fresh run.sh. node scripts/ops-test/inbox.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
const B = 'http://localhost:3100', secret = fs.readFileSync(new URL('./out/ops_secret', import.meta.url), 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const J = 'jacob@embodiedphilosophy.com', FLOSS = 'floss@example.com', CAROLYN = 'carolyn@example.com';
const post = async (u, body, who = J) => { const r = await fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const page = async (u, who = J) => { const r = await fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } }); return { status: r.status, text: await r.text() }; };
// On a fresh mock the Faculty Invitations and Inbox Messages tabs don't exist until the first save makes them, and the page remembers a
// missing tab for a minute (lib/google.js). So the first reads after each tab appears wait for it: up to 80 s, read every 5 s.
const until = async (u, ok, who = J) => { let r; for (let k = 0; k < 17; k++) { r = await page(u, who); if (ok(r.text)) break; await new Promise(z => setTimeout(z, 5000)); } return r; };
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const offs = (await page('/ops/teachers?view=invitations&new=1')).text;
const keys = [...offs.matchAll(/value="((?:series|event):[^"]+)"/g)].map(m => m[1]);
t('the invitation form lists programs to invite to', keys.length >= 3, keys);
const mk = (name, i, extra = {}) => post('/api/ops/faculty', { action: 'create', name, email: `${name.split(' ')[0].toLowerCase()}.inbox@example.com`, kind: 'Lecture', offering: keys[i], fee: '250', fee_unit: 'session', template: '', message: `Dear ${name.split(' ')[0]}, we would love you to teach with us.`, ...extra });
const a = await mk('Onika Test', 0), b = await mk('Abba Test', 1), c = await mk('Nataraj Test', 2);
t('three invitations made', a.ok && b.ok && c.ok, [a, b, c]);
const ida = a.id || a.invite?.id;
const home = await until('/ops/teachers?view=invitations', h => /Onika Test/.test(h) && /Abba Test/.test(h) && /Nataraj Test/.test(h));
t('the inbox opens with the three conversations', home.status === 200 && /Onika Test/.test(home.text) && /Abba Test/.test(home.text) && /Nataraj Test/.test(home.text));
t('each is "waiting on them" at first', /0 need our reply · 3 waiting on them/.test(home.text.replace(/<[^>]+>/g, '')), home.text.match(/\d need our reply[^<]*/)?.[0]);
const th = `inv:${ida}`;
t('logging their reply makes it need ours', (await post('/api/ops/inbox', { action: 'logreply', thread: th, body: 'Yes in principle! What is the honorarium?' })).ok);
const after = await until('/ops/teachers?view=invitations&folder=needs', h => /Onika Test/.test(h));
t('the Needs our reply folder shows it', /Onika Test/.test(after.text) && !/Abba Test/.test(after.text.replace(/.*ib-list/s, '')) , after.status);
t('a private note is kept and marked team only', (await post('/api/ops/inbox', { action: 'note', thread: th, body: '@Jake offer our standard rate' }, FLOSS)).ok && /team note/.test((await page(`/ops/teachers?view=invitations&t=${encodeURIComponent(th)}`)).text));
const rep = await post('/api/ops/inbox', { action: 'reply', thread: th, body: 'Thank you! Our standard rate applies.' });
t('a reply is saved on the thread', rep.ok, rep);
const sent = await page(`/ops/teachers?view=invitations&t=${encodeURIComponent(th)}`);
t('the reply shows, and the thread is waiting on them again', /Our standard rate applies/.test(sent.text) && /Waiting on them|Invited/.test(sent.text));
// the team mailbox (the mock's Gmail): replies go out as team@ to the TEST address only; teachers' answers are picked up once each
const M = 'http://localhost:4555', gl = async () => (await fetch(M + '/gmail/__log')).json();
const g = await gl();
t('the reply went out through the team mailbox, to the test address only', g.sent.length === 1 && g.sent[0].to === 'test-teacher@example.com' && !JSON.stringify(g.sent).includes('onika.inbox'), g);
t('and says so on the thread', /sent to the test address, from team@/.test((await page(`/ops/teachers?view=invitations&t=${encodeURIComponent(th)}`)).text));
const inj = body => fetch(M + '/gmail/__inject', { method: 'POST', body: JSON.stringify(body) });
await inj({ from: 'onika.inbox@example.com', name: 'Onika Test', subject: 'Re: Living Room Lecture', text: 'Wonderful, I will do it.\n\nOn Fri, 11 Dec 2026 at 10:00, EP wrote:\n> Thank you! Our standard rate applies.' });
await inj({ from: 'stranger@example.com', subject: 'Hello', text: 'Not a teacher we invited.' });
const s1 = await post('/api/ops/inbox', { action: 'sync' });
t('checking the mailbox picks up the invited teacher’s answer (and not a stranger)', s1.ok && s1.added === 1, s1);
t('checking again adds nothing', (await post('/api/ops/inbox', { action: 'sync' })).added === 0);
const got = (await page(`/ops/teachers?view=invitations&t=${encodeURIComponent(th)}`)).text;
t('their answer is on the thread without the quoted history', /Wonderful, I will do it/.test(got) && !/standard rate applies\.<\/p>[^]*On Fri/.test(got.replace(/.*Wonderful/s, 'Wonderful')) && /Needs reply/.test(got.replace(/<[^>]+>/g, '')) , got.length);
t('replying to it keeps the Gmail conversation (In-Reply-To)', (await post('/api/ops/inbox', { action: 'reply', thread: th, body: 'Great, see you then.' })).ok && (await gl()).sent[1].inReplyTo.includes('@mock'));
t('only editors can check the mailbox', (await post('/api/ops/inbox', { action: 'sync' }, 'ichha@example.com')).status === 403);
t('someone who can’t edit programs can add a note but not reply', (await post('/api/ops/inbox', { action: 'note', thread: th, body: 'fyi' }, 'ichha@example.com')).ok && (await post('/api/ops/inbox', { action: 'reply', thread: th, body: 'x' }, 'ichha@example.com')).status === 403);
t('an assignment is kept', (await post('/api/ops/inbox', { action: 'assign', thread: th, to: 'Floss' })).ok && /Floss · 1/.test((await page('/ops/teachers?view=invitations')).text.replace(/<[^>]+>/g, '')));
t('archive moves it out of the inbox', (await post('/api/ops/inbox', { action: 'archive', thread: th })).ok && !/Onika Test/.test((await page('/ops/teachers?view=invitations')).text.replace(/.*ib-list/s, '').replace(/ib-thread.*/s, '')));
t('and into Archived', /Onika Test/.test((await page('/ops/teachers?view=invitations&folder=archived')).text));
t('an unknown conversation is a 404', (await post('/api/ops/inbox', { action: 'note', thread: 'inv:nope', body: 'x' })).status === 404);
t('/ops/teachers?view=invitations&new=1 still opens the form', /Write to a teacher/.test((await page('/ops/teachers?view=invitations&new=1')).text));
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
