// Teacher Inbox: the header track's last step. An invitation sent with an agreement ends on "Agreement signed"; one sent without (it can only be
// accepted, never signed) ends on "No agreement needed", done once they say yes. Pure rules first, then the page against the mock when it runs.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/inbox-agreement.mjs   (page checks: fresh run.sh, then `source scripts/ops-test/env.sh`)
import crypto from 'node:crypto';
import fs from 'node:fs';
import { buildThreads } from '../../lib/ops/inboxthreads.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };

const base = { offering: 'series:test', offering_title: 'Test Series', name: 'Ana Test', email: 'ana@example.com', created_at: '2026-12-01T10:00:00Z', created_by: 'Jacob' };
const last = inv => buildThreads([{ id: '1', ...base, ...inv }], [], { today: '2026-12-17' })[0].steps.at(-1);
const steps = inv => buildThreads([{ id: '1', ...base, ...inv }], [], { today: '2026-12-17' })[0].steps;

let s = last({ template: '', status: 'accepted', responded_at: '2026-12-02T10:00:00Z' });
t('accepted without an agreement: the last step is "No agreement needed", done', s.label === 'No agreement needed' && s.done && !s.next, s);
t('… and nothing on the track is left as next', !steps({ template: '', status: 'accepted', responded_at: '2026-12-02T10:00:00Z' }).some(x => x.next));
s = last({ template: '', status: 'sent' });
t('sent without an agreement: "No agreement needed", not done until they say yes', s.label === 'No agreement needed' && !s.done, s);
s = last({ template: 'Standard teaching agreement', status: 'sent' });
t('sent with an agreement: "Agreement signed", not done', s.label === 'Agreement signed' && !s.done, s);
s = last({ template: 'Standard teaching agreement', status: 'signed', responded_at: '2026-12-02T10:00:00Z' });
t('signed: "Agreement signed", done', s.label === 'Agreement signed' && s.done, s);

// The page: a series invitation without an agreement, accepted, shows the new last step in its header (skipped when the app isn't running)
const B = 'http://localhost:3100', sf = new URL('./out/ops_secret', import.meta.url);
const up = fs.existsSync(sf) && await fetch(B + '/ops/login').then(() => true).catch(() => false);
if (!up) console.log('SKIP  page checks (start run.sh first)');
else {
  const secret = fs.readFileSync(sf, 'utf8').trim();
  const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
  const J = 'jacob@embodiedphilosophy.com';
  const get = u => fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(J)}` } }).then(r => r.text());
  const post = (u, body) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(J)}` }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => ({}));
  const series = [...(await get('/ops/teachers?view=invitations&new=1')).matchAll(/value="(series:[^"]+)"/g)].map(m => m[1])[0];
  const made = await post('/api/ops/faculty', { action: 'create', name: 'Nora Bare', email: 'nora.bare@example.com', kind: 'Lecture', offering: series, fee: '250', fee_unit: 'session', template: '', message: 'Dear Nora, would you teach with us?' });
  const acc = made.link ? await post('/api/invite', { token: made.link.split('/invite/')[1], action: 'accept' }) : {};
  t('an invitation without an agreement is made and accepted', made.ok && acc.status === 'accepted', [made.ok, acc]);
  const id = made.id || made.invite?.id;
  let h = '';
  for (let k = 0; k < 8; k++) { h = await get(`/ops/teachers?view=invitations&folder=confirmed&t=${encodeURIComponent(`inv:${id}`)}`); if (/Nora Bare<\/h2>/.test(h)) break; await new Promise(r => setTimeout(r, 10000)); } // the list read is cached up to a minute
  // the page streams: the step is either plain HTML (<li class="done">…No agreement needed) or in the React payload (["$","li","No agreement needed",{"className":"done"…)
  const done = /<li class="done">(?:(?!<li).)*?No agreement needed/s.test(h) || /\\?"li\\?",\\?"No agreement needed\\?",\{\\?"className\\?":\\?"done/.test(h);
  t('its header track ends on "No agreement needed", done', done, (h.match(/.{0,80}No agreement needed.{0,60}/) || [''])[0]);
}
console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
