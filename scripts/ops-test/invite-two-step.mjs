// Teacher Outreach: inviting a teacher in two steps. "Write to a teacher" sends an informal first email from team@ (a pre-written letter,
// changed as needed, no Yes button) and starts an 'asked' conversation; once they're interested, the formal invitation (fee, agreement,
// Yes / Not this time) goes from the thread. Pure letter rules first, then the flow against the mock (nothing real is touched; mail goes to
// the mock's Gmail and Resend recorders).
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/invite-two-step.mjs   (flow: fresh run.sh, then `source scripts/ops-test/env.sh`)
import crypto from 'node:crypto';
import fs from 'node:fs';
import { LETTERS, fillLetter, whenLine, kindFor } from '../../lib/ops/inviteletters.js';
import { buildThreads } from '../../lib/ops/inboxthreads.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };

// 1. The letters
for (const l of LETTERS) {
  const m = fillLetter(l, { name: 'Ana María Ruiz', program: 'The Heart of Recognition', dates: ['2027-02-06', '2027-02-13', '2027-02-20', '2027-02-27'], me: 'Floss Harry' });
  t(`letter "${l.label}": name, program and sender filled, no placeholder left`, /Dear Ana,/.test(m.body) && m.body.includes('The Heart of Recognition') && (l.key === 'short' ? /\nFloss$/.test(m.body) : /\nFloss\nEmbodied Philosophy$/.test(m.body)) && !/[{}]/.test(m.subject + m.body), m);
  t(`letter "${l.label}": the dates are in it, and nothing to click`, m.body.includes('from Saturday 6 February to Saturday 27 February') && !/yes|agreement|\$/i.test(m.body.replace(/Yes,? /, '')), m.body);
}
t('one date reads as a day', whenLine(['2027-03-04']) === 'We have it planned for Thursday 4 March.', whenLine(['2027-03-04']));
t('two or three dates are listed', whenLine(['2027-03-11', '2027-03-04']) === 'The sessions are on Thursday 4 March and Thursday 11 March.', whenLine(['2027-03-11', '2027-03-04']));
t('no dates leaves no sentence and no gap', !/ \n|  /.test(fillLetter(LETTERS[2], { name: 'Ana', program: 'X', dates: [], me: 'Jo' }).body), fillLetter(LETTERS[2], { name: 'Ana', program: 'X', dates: [], me: 'Jo' }).body);
t('no name: "Dear friend,"', /^Dear friend,/.test(fillLetter(LETTERS[0], { program: 'X' }).body));
t('a series starts as a Course, a session as a Lecture', kindFor('series:abc') === 'Course' && kindFor('event:S1') === 'Lecture');

// 2. The thread rules
const base = { id: 'A1', name: 'Ana Ruiz', email: 'ana@example.com', offering: 'series:x', offering_title: 'X', created_at: '2026-12-10T10:00:00Z', created_by: 'Floss', subject: 'Teaching X?', message: 'Dear Ana, …' };
const first = { id: 'M1', thread: 'inv:A1', at: '2026-12-10T10:00:01Z', dir: 'out', author: 'Floss', body: 'Dear Ana, …', via: 'sent from team@' };
const reply = { id: 'M2', thread: 'inv:A1', at: '2026-12-11T09:00:00Z', dir: 'in', author: 'Ana Ruiz', body: 'Sounds lovely, what is the fee?' };
let th = buildThreads([{ ...base, status: 'asked' }], [first], { today: '2026-12-12' })[0];
t('asked: the first email opens the thread once, with its subject', th.msgs.length === 1 && th.msgs[0].kind === 'ask' && th.msgs[0].subject === 'Teaching X?', th.msgs);
t('asked: waiting on them, not in Sent', th.folder.waiting && !th.folder.sent, th.folder);
t('asked: the track has the first email done and the invitation still to come', th.steps.map(s => `${s.label}:${s.done ? 1 : 0}`).join(' ') === 'First email:1 Replied:0 Invitation:0 Said yes:0 Agreement:0', th.steps);
th = buildThreads([{ ...base, status: 'asked' }], [first, reply], { today: '2026-12-12' })[0];
t('their reply: it needs ours', th.folder.needs && th.steps[1].done && th.steps[2].next, th.folder);
th = buildThreads([{ ...base, status: 'sent', offered_at: '2026-12-12T10:00:00Z', offered_by: 'Jacob', offer_note: 'Thank you!', template: 'Standard teaching agreement' }], [first, reply], { today: '2026-12-12' })[0];
t('formal invitation: it joins the thread at the time it went, after their reply', th.msgs.map(m => m.kind).join(',') === 'ask,reply,invitation' && th.msgs[2].author === 'Jacob' && th.msgs[2].body === 'Thank you!', th.msgs.map(m => m.kind));
t('formal invitation: the track shows it done and the agreement to sign', th.steps.map(s => `${s.label}:${s.done ? 1 : 0}`).join(' ') === 'First email:1 Replied:1 Invitation:1 Said yes:0 Agreement signed:0', th.steps);
th = buildThreads([{ ...base, status: 'declined', responded_at: '2026-12-12T10:00:00Z' }], [first], { today: '2026-12-12' })[0];
t('declined before any formal invitation: recorded by the team', th.msgs.at(-1).body === 'Not this time (recorded by the team)', th.msgs.at(-1));
th = buildThreads([{ ...base, subject: '', message: 'Old', status: 'sent', template: '' }], [], { today: '2026-12-12' })[0];
t('an invitation sent straight away (Faculty planning) reads as before', th.msgs[0].kind === 'invitation' && th.steps[2].done && th.steps[4].label === 'No agreement needed', th.steps);

// 3. The flow on the page (skipped when the app isn't running)
const B = 'http://localhost:3100', M = 'http://localhost:4555', sf = new URL('./out/ops_secret', import.meta.url);
const up = fs.existsSync(sf) && await fetch(B + '/ops/login').then(() => true).catch(() => false);
if (!up) console.log('SKIP  the flow (start run.sh first)');
else {
  const secret = fs.readFileSync(sf, 'utf8').trim();
  const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
  const J = 'jacob@embodiedphilosophy.com', ICHHA = 'ichha@example.com', FLOSS2 = 'floss@example.com';
  const page = (u, who = J) => fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } }).then(r => r.text());
  const post = (u, body, who = J) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
  // a fresh mock has no invitation or message tabs yet, and a missing tab is remembered for a minute: wait for the first read after one appears
  const until = async (u, ok) => { let h = ''; for (let k = 0; k < 17; k++) { h = await page(u); if (ok(h)) break; await new Promise(z => setTimeout(z, 5000)); } return h; };
  const gl = async () => (await fetch(M + '/gmail/__log')).json();

  const pop = await page('/ops/teachers?view=invitations&new=1');
  t('the pop-up is "Write to a teacher", with the letters to start from', /Write to a teacher/.test(pop) && LETTERS.every(l => pop.includes(l.label)) && /id="iv-body"/.test(pop) && !/id="iv-fee"/.test(pop));
  t('no fee or agreement in it', !/Course-specific terms|id="iv-tpl"/.test(pop));
  const series = [...pop.matchAll(/value="(series:[^"]+)"/g)].map(m => m[1])[0];
  t('it lists programs to write about', !!series, series);

  t('subject and message are required', (await post('/api/ops/faculty', { action: 'ask', name: 'Ana Ruiz', email: 'ana.two@example.com', offering: series, subject: 'Hi', body: '' })).status >= 400);
  t('someone who can’t invite is refused', (await post('/api/ops/faculty', { action: 'ask', name: 'Ana Ruiz', email: 'ana.two@example.com', offering: series, subject: 'Hi', body: 'x' }, ICHHA)).status === 403);
  const before = (await gl()).sent.length;
  const ask = await post('/api/ops/faculty', { action: 'ask', name: 'Ana Ruiz', email: 'ana.two@example.com', offering: series, subject: 'Teaching with us?', body: 'Dear Ana,\n\nWould you like to teach this with us? Ask me anything.\n\nWarmly,\nJake' });
  t('the first email is sent and the conversation made', ask.status === 200 && ask.id, ask);
  const g = await gl(), out = g.sent.slice(before);
  t('it went from team@ (the mock Gmail) with its own subject, once', out.length === 1 && out[0].subject === 'Teaching with us?', out.map(x => x.subject));
  t('… and has nothing to click: no invitation link', out.length === 1 && !/\/invite\//.test(JSON.stringify(out[0])), out[0]);
  const thread = `inv:${ask.id}`, tu = `/ops/teachers?view=invitations&t=${encodeURIComponent(thread)}`;
  let h = await until(tu, x => x.includes('Ana Ruiz</h2>') || x.includes('Teaching with us?'));
  t('the thread opens with the first email and its subject', h.includes('Teaching with us?') && h.includes('Ask me anything.'));
  t('it is "Asked" and offers the formal invitation', /ib-pill">Asked</.test(await page('/ops/teachers?view=invitations&folder=waiting')) && h.includes('Send the formal invitation'));
  t('no invitation box yet', !h.includes('The formal invitation<') && !/<h4>The invitation<\/h4>/.test(h));

  // they write back with a question; we answer in the same conversation
  await fetch(M + '/gmail/__inject', { method: 'POST', body: JSON.stringify({ from: 'ana.two@example.com', name: 'Ana Ruiz', subject: 'Re: Teaching with us?', text: 'I would love to. What is the honorarium?' }) });
  const s1 = await post('/api/ops/inbox', { action: 'sync' });
  t('their reply comes into the conversation', s1.status === 200 && s1.added === 1, s1);
  const r1 = await post('/api/ops/inbox', { action: 'reply', thread, body: 'Our standard rate. I’ll send the formal invitation now.' });
  t('our reply goes in the same Gmail conversation', r1.status === 200 && (await gl()).sent.at(-1).inReplyTo?.includes('@mock'), (await gl()).sent.at(-1));

  // the formal invitation
  const op = await page(`${tu}&offer=1`);
  t('the formal invitation pop-up has the fee and agreement', /Formal invitation for (<!-- -->|\\?",\\?")?Ana/.test(op) && /id="iv-fee"/.test(op) && /id="iv-tpl"/.test(op));
  t('someone who can’t invite can’t send it', (await post('/api/ops/faculty', { action: 'offer', id: ask.id, name: 'Ana Ruiz', email: 'ana.two@example.com', offering: series, kind: 'Course', fee: '300', fee_unit: 'session', template: '' }, ICHHA)).status === 403);
  const off = await post('/api/ops/faculty', { action: 'offer', id: ask.id, name: 'Ana Ruiz', email: 'ana.two@example.com', offering: series, kind: 'Course', fee: '300', fee_unit: 'session', message: 'So glad you said yes.', template: '' });
  t('it is sent, with a Yes link', off.status === 200 && /\/invite\//.test(off.link || ''), off);
  t('it can’t be sent twice', (await post('/api/ops/faculty', { action: 'offer', id: ask.id, name: 'Ana Ruiz', email: 'ana.two@example.com', offering: series, kind: 'Course', fee: '300', fee_unit: 'session', template: '' })).status >= 400);
  h = await page(tu);
  t('the thread shows the formal invitation with the note and the fee', h.includes('The formal invitation') && h.includes('So glad you said yes.') && h.includes('$300'));
  t('the invitation is marked Invited now', /ib-pill">Invited</.test(await page('/ops/teachers?view=invitations&folder=waiting')));
  const acc = await post('/api/invite', { token: off.link.split('/invite/')[1].split('?')[0], action: 'accept' });
  t('their Yes (no agreement) puts them on the sessions', acc.ok && acc.status === 'accepted', acc);
  t('and the conversation is in Said yes', (await until('/ops/teachers?view=invitations&folder=confirmed', x => x.includes('Ana Ruiz'))).includes('Ana Ruiz'));

  // a teacher who isn't available, before any formal invitation
  const ask2 = await post('/api/ops/faculty', { action: 'ask', name: 'Bo Lind', email: 'bo.two@example.com', offering: series, subject: 'A talk?', body: 'Dear Bo, would you?' });
  const d = await post('/api/ops/inbox', { action: 'decline', thread: `inv:${ask2.id}` });
  t('"They’re not available" closes an asked conversation, and nothing is sent to them', d.status === 200 && !(await gl()).sent.some(x => x.to === 'bo.two@example.com' && /not this time/i.test(JSON.stringify(x))), d);
  t('… it is in Declined', (await until('/ops/teachers?view=invitations&folder=declined', x => x.includes('Bo Lind'))).includes('Bo Lind'));

  // deleting someone from the invitations: it leaves the inbox, nothing is sent; someone who has said yes can't be deleted here
  const ask4 = await post('/api/ops/faculty', { action: 'ask', name: 'Eli Moss', email: 'eli.four@example.com', offering: series, subject: 'A mistake', body: 'Dear Eli, sent by mistake.' });
  const tu4 = `/ops/teachers?view=invitations&t=${encodeURIComponent(`inv:${ask4.id}`)}`;
  t('an open conversation offers "Delete this invitation"', (await until(tu4, x => x.includes('Eli Moss</h2>'))).includes('Delete this invitation'));
  t('someone who can’t invite can’t delete', (await post('/api/ops/inbox', { action: 'delete', thread: `inv:${ask4.id}` }, ICHHA)).status === 403);
  const n4 = (await gl()).sent.length;
  const del = await post('/api/ops/inbox', { action: 'delete', thread: `inv:${ask4.id}` });
  t('delete takes it off the inbox and sends nothing', del.status === 200 && (await gl()).sent.length === n4, del);
  t('… it is gone from Everyone', !(await until('/ops/teachers?view=invitations', x => !x.includes('Eli Moss'))).includes('Eli Moss'));
  t('a teacher who said yes can’t be deleted', (await post('/api/ops/inbox', { action: 'delete', thread })).status >= 400);
  t('… and the Said yes conversation has no Delete button', !(await page(tu)).includes('Delete this invitation'));

  // From whom: the team, or Jacob's or Floss's own Gmail; replies to a person come back from that one thread in their mailbox
  const JB = 'jacob@embodiedphilosophy.com', FL = 'floss@embodiedphilosophy.com';
  t('the pop-up offers the team, Jacob and Floss as senders', /id="iv-from"/.test(pop) && pop.includes('The team (') && pop.includes(`Jacob Kyle (${JB})`) && pop.includes(`Floss Harry (${FL})`));
  t('it starts from the signed-in person’s own address', new RegExp(`<option selected="" value="${JB}"|<option value="${JB}" selected=""`).test(pop), (pop.match(/<select id="iv-from"[\s\S]*?<\/select>/) || [''])[0].slice(0, 300));
  t('an address that can’t send from here is refused', (await post('/api/ops/faculty', { action: 'ask', name: 'Cy Lee', email: 'cy.three@example.com', offering: series, from: 'someone@gmail.com', subject: 'Hi', body: 'Dear Cy' })).status >= 400);
  const n0 = (await gl()).sent.length;
  const ask3 = await post('/api/ops/faculty', { action: 'ask', name: 'Dana Ruiz', email: 'dana.three@example.com', offering: series, from: JB, subject: 'Would you teach with us?', body: 'Dear Dana,\n\nWould you?\n\nJacob' });
  const s3 = (await gl()).sent.slice(n0);
  t('from Jacob: it goes from his Gmail, in a new thread', ask3.status === 200 && s3.length === 1 && s3[0].from.includes(`<${JB}>`) && /^newthread/.test(s3[0].threadId), s3);
  const th3 = `inv:${ask3.id}`, tu3 = `/ops/teachers?view=invitations&t=${encodeURIComponent(th3)}`;
  h = await until(tu3, x => x.includes('Would you teach with us?'));
  t('the thread says where it went from, and replies go from there too', h.includes(`from ${JB}`) && h.includes('Send from jacob@'));
  // the teacher answers Jacob (in his mailbox, in that thread); other mail in his mailbox, even from her, is not read
  await fetch(M + '/gmail/__inject', { method: 'POST', body: JSON.stringify({ box: JB, threadId: s3[0].threadId, from: 'dana.three@example.com', name: 'Dana Ruiz', subject: 'Re: Would you teach with us?', text: 'Yes please, tell me more.' }) });
  await fetch(M + '/gmail/__inject', { method: 'POST', body: JSON.stringify({ box: JB, threadId: s3[0].threadId, from: 'colleague@example.com', name: 'Someone Else', subject: 'Re: Would you teach with us?', text: 'Not from the teacher.' }) });
  await fetch(M + '/gmail/__inject', { method: 'POST', body: JSON.stringify({ box: JB, from: 'dana.three@example.com', name: 'Dana Ruiz', subject: 'Something personal', text: 'A private note to Jacob.' }) });
  const s4 = await post('/api/ops/inbox', { action: 'sync' });
  t('her answer to Jacob comes into the conversation (and only that)', s4.status === 200 && s4.added === 1, s4);
  t('checking again adds nothing', (await post('/api/ops/inbox', { action: 'sync' })).added === 0);
  h = await page(tu3);
  t('it is on the thread; the other mail is not', h.includes('Yes please, tell me more.') && !h.includes('A private note to Jacob.') && !h.includes('Not from the teacher.'));
  const r3 = await post('/api/ops/inbox', { action: 'reply', thread: th3, body: 'Wonderful. Details soon.' }, FLOSS2);
  const last3 = (await gl()).sent.at(-1);
  t('a reply (even by Floss) goes from Jacob’s Gmail, in the same thread, answering her', r3.status === 200 && last3.from.includes(`<${JB}>`) && last3.threadId === s3[0].threadId && last3.continued && last3.inReplyTo.includes('@mock'), last3);
  t('… and the thread says who sent it', (await page(tu3)).includes(`from ${JB} by Floss`));
}
console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
